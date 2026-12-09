import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import type { MachineDef } from "../content";
import { buyMachine, click, machineCost, ownedCount } from "./actions";
import { isUnlocked, unlockedLayers } from "./dig";
import { newGame } from "./state";
import { buildGraph, computeRates } from "./rates";
import { tick } from "./tick";
import type { GameState } from "./types";

const STEP = 100;
const CLICKS_PER_SEC = 5;
/** 掘削 1 m/s を お金 何G/s 相当とみなすか（買い物の評価用）。 */
const DIG_WEIGHT = 10;

function rng() {
  return 0.5;
}

function placementFor(def: MachineDef, s: GameState): string {
  return def.placement === "layer" ? unlockedLayers(s, CONTENT).at(-1)!.id : def.placement;
}

function candidates(s: GameState): MachineDef[] {
  return CONTENT.machines.filter(
    (d) =>
      d.stage !== "cat" &&
      isUnlocked(d.unlock, s) &&
      machineCost(d, ownedCount(s, d.id)) <= s.money,
  );
}

function score(s: GameState) {
  const r = computeRates(s, CONTENT);
  return r.moneyPerSec + DIG_WEIGHT * r.digMetersPerSec;
}

/**
 * 買い手：買える機械のうち「費用あたりの伸び」(Δ(お金/s + DIG_WEIGHT×掘削m/s) / 費用) が最大のものを買う。
 * どれを買っても伸びが 0 のときは、深い層のライン（採掘・運搬・出荷）で一番容量の小さい工程の
 * 一番安い機械か、掘削機の安い方を目標にして、買えるまで貯める。
 */
function buyStep(s: GameState): MachineDef | null {
  const base = score(s);
  let best: { def: MachineDef; ratio: number } | null = null;
  for (const def of candidates(s)) {
    const trial = structuredClone(s);
    if (!buyMachine(trial, CONTENT, def.id, placementFor(def, s))) continue;
    const cost = machineCost(def, ownedCount(s, def.id));
    const ratio = (score(trial) - base) / cost;
    if (ratio > 1e-12 && (!best || ratio > best.ratio)) best = { def, ratio };
  }
  let target: MachineDef | null = best?.def ?? null;
  if (!target) {
    const layer = unlockedLayers(s, CONTENT).at(-1)!.id;
    const g = buildGraph(s, CONTENT, 1);
    const cap = (stage: string) =>
      g.nodes.find((n) => n.stage === stage && (stage === "ship" || n.layer === layer))!.capacity;
    const stages = ["mine", "transport", "ship"].sort((a, b) => cap(a) - cap(b));
    const unlocked = CONTENT.machines.filter((d) => d.stage !== "cat" && isUnlocked(d.unlock, s));
    const cheapest = (stage: string) =>
      unlocked
        .filter((d) => d.stage === stage)
        .sort(
          (a, b) => machineCost(a, ownedCount(s, a.id)) - machineCost(b, ownedCount(s, b.id)),
        )[0];
    const options = [cheapest(stages[0]!), cheapest("dig")].filter(Boolean) as MachineDef[];
    options.sort(
      (a, b) => machineCost(a, ownedCount(s, a.id)) - machineCost(b, ownedCount(s, b.id)),
    );
    const t = options[0];
    if (t && machineCost(t, ownedCount(s, t.id)) <= s.money) target = t;
  }
  if (target) buyMachine(s, CONTENT, target.id, placementFor(target, s));
  return target;
}

interface BotResult {
  s: GameState;
  firstMachineAt: number;
  firstIncomeAt: number;
  atBedrock: {
    machineDig: number;
    clickDig: number;
    machineMoney: number;
    clickMoney: number;
  } | null;
}

function runBot(clickUntilMs: number, maxMs: number): BotResult {
  const s = newGame(0);
  let clickAcc = 0;
  let firstMachineAt = -1;
  let firstIncomeAt = -1;
  let atBedrock: BotResult["atBedrock"] = null;
  let lastTopsoil: ReturnType<typeof computeRates> | null = null;
  while (s.now < maxMs) {
    if (s.now < clickUntilMs) {
      clickAcc += (CLICKS_PER_SEC * STEP) / 1000;
      while (clickAcc >= 1) {
        click(s, CONTENT);
        clickAcc -= 1;
      }
    }
    // 1ティックに複数台買えるよう、買えなくなるまで繰り返す
    for (let i = 0; i < 20 && buyStep(s); i++) {
      if (firstMachineAt < 0) firstMachineAt = s.now;
    }
    tick(s, CONTENT, STEP, rng);
    const r = computeRates(s, CONTENT);
    if (firstIncomeAt < 0 && r.moneyPerSec > 0) firstIncomeAt = s.now;
    if (s.depth < 50) lastTopsoil = r;
    else {
      // 岩盤に入る直前（表土）のレートで比べる
      const r = lastTopsoil!;
      atBedrock = {
        machineDig: r.digPower,
        clickDig: r.clickPower * CLICKS_PER_SEC,
        machineMoney: r.moneyPerSec,
        clickMoney: r.clickMoney * CLICKS_PER_SEC,
      };
      break;
    }
  }
  return { s, firstMachineAt, firstIncomeAt, atBedrock };
}

describe("balance (sensible bot, 5 clicks/s)", () => {
  const active = runBot(Infinity, 20 * 60_000);
  it("first machine is affordable within 60s", () => {
    expect(active.firstMachineAt).toBeGreaterThanOrEqual(0);
    expect(active.firstMachineAt).toBeLessThanOrEqual(60_000);
  });
  it("first complete topsoil line earns within 3 minutes", () => {
    expect(active.firstIncomeAt).toBeGreaterThan(0);
    expect(active.firstIncomeAt).toBeLessThanOrEqual(180_000);
  });
  it("reaches bedrock (50m) between 5 and 15 minutes", () => {
    expect(active.s.depth).toBeGreaterThanOrEqual(50);
    expect(active.s.now).toBeGreaterThanOrEqual(5 * 60_000);
    expect(active.s.now).toBeLessThanOrEqual(15 * 60_000);
  });
  it("machines out-dig and out-earn clicking by the time bedrock is reached", () => {
    const b = active.atBedrock!;
    expect(b.machineDig).toBeGreaterThan(b.clickDig);
    expect(b.machineMoney).toBeGreaterThan(b.clickMoney);
  });
  it("an idle bot (clicks only the first 120s) reaches bedrock within 30 minutes", () => {
    const idle = runBot(120_000, 30 * 60_000);
    expect(idle.s.depth).toBeGreaterThanOrEqual(50);
    expect(idle.s.now).toBeLessThanOrEqual(30 * 60_000);
  });
});
