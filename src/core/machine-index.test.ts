import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import type { Content, MachineDef } from "../content";
import { buyMachine, buyMachines, ownedCount } from "./actions";
import { isUnlocked } from "./dig";
import { collectEffects, mult } from "./effects";
import { Game, seededRng } from "./game";
import { countOf, machineIndex, stageCountAt } from "./machine-index";
import { relocate } from "./prestige";
import { scanMachines } from "./rates";
import { newGame } from "./state";
import type { GameState, Rng } from "./types";

const PLACES = [...CONTENT.layers.map((l) => l.id), "surface", "frontier", "nowhere"];
const TYPES = [...CONTENT.machines.map((m) => m.id), "unknown-machine"];
const STAGES = ["mine", "transport", "smelt", "ship", "power", "dig", "cat"] as const;

const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;

/** 機械をでたらめに置いた状態（定義の無い種類・ありえない置き場も混ぜる）。 */
function randomState(rng: Rng, n: number): GameState {
  const s = newGame(0);
  s.depth = rng() * 4_000;
  for (let i = 0; i < n; i++) {
    s.machines.push({
      id: s.nextMachineId++,
      type: pick(rng, TYPES),
      layer: pick(rng, PLACES),
      slot: Math.floor(rng() * 20),
    });
  }
  s.upgrades = CONTENT.upgrades.filter(() => rng() < 0.3).map((u) => u.id);
  s.machineLevels = Object.fromEntries(
    CONTENT.machines.filter(() => rng() < 0.3).map((m) => [m.id, Math.floor(rng() * 10)]),
  );
  s.cat.mood = rng() * 100;
  return s;
}

/** 索引を使う前の数え方（すべての機械をなめる）。 */
const scanCount = (s: GameState, type: string, layer?: string) =>
  s.machines.filter((m) => m.type === type && (layer === undefined || m.layer === layer)).length;
const scanStageCount = (s: GameState, c: Content, layer: string, stage: string) => {
  const stageOf = new Map(c.machines.map((m) => [m.id, m.stage]));
  return s.machines.filter((m) => m.layer === layer && stageOf.get(m.type) === stage).length;
};

/** 索引を使う前の rates.ts の scanMachines（42d266d）をそのまま写したもの。 */
function oldScan(s: GameState, c: Content, forcedEfficiency?: number) {
  const eff = collectEffects(s, c);
  const defs = new Map(c.machines.map((m) => [m.id, m]));
  const puMult = mult(eff, { kind: "powerUse" });
  let gen = 0;
  let use = 0;
  for (const inst of s.machines) {
    const d = defs.get(inst.type);
    if (!d) continue;
    if (d.stage === "power") gen += d.output * mult(eff, { kind: "machine", id: d.id });
    use += d.powerUse * puMult;
  }
  const efficiency = forcedEfficiency ?? (use <= gen ? 1 : gen / use);
  const unit = (d: MachineDef): number =>
    d.output *
    mult(eff, { kind: "machine", id: d.id }) *
    mult(eff, { kind: "stage", stage: d.stage }) *
    (d.powerUse > 0 ? efficiency : 1);
  const caps = new Map<string, Map<string, number>>();
  let dig = 0;
  for (const inst of s.machines) {
    const d = defs.get(inst.type);
    if (!d) continue;
    if (d.stage === "dig") {
      dig += unit(d);
      continue;
    }
    let byStage = caps.get(inst.layer);
    if (!byStage) caps.set(inst.layer, (byStage = new Map()));
    // 鉱石処理の機械・材料を作る機械は、段ごとに違うので機械の種類ごと
    const key = d.stage === "process" || d.stage === "material" ? d.id : d.stage;
    byStage.set(key, (byStage.get(key) ?? 0) + unit(d));
  }
  return { gen, use, efficiency, caps, dig };
}

/** 足す順が違うので、最後の桁だけはずれてよい（相対 1e-12）。 */
const close = (a: number, b: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(a), Math.abs(b)));

function expectSameCounts(s: GameState): void {
  for (const type of TYPES) {
    expect(ownedCount(s, type), type).toBe(scanCount(s, type));
    expect(countOf(s, type), type).toBe(scanCount(s, type));
    for (const layer of PLACES) expect(ownedCount(s, type, layer)).toBe(scanCount(s, type, layer));
  }
  for (const layer of PLACES) {
    for (const stage of STAGES) {
      expect(stageCountAt(s, CONTENT, layer, stage), `${layer} ${stage}`).toBe(
        scanStageCount(s, CONTENT, layer, stage),
      );
    }
  }
  for (const d of CONTENT.machines) {
    const u = { machine: { id: d.id, count: scanCount(s, d.id) } };
    expect(isUnlocked(u, s)).toBe(true);
    expect(isUnlocked({ machine: { id: d.id, count: scanCount(s, d.id) + 1 } }, s)).toBe(false);
  }
}

describe("machine index", () => {
  it("counts per (type, layer) and (layer, stage) match a full scan on random states", () => {
    const rng = seededRng(7);
    for (let k = 0; k < 40; k++) expectSameCounts(randomState(rng, Math.floor(rng() * 300)));
  });

  it("the rates scan from the index matches the old full scan on random states", () => {
    const rng = seededRng(11);
    for (let k = 0; k < 60; k++) {
      const s = randomState(rng, Math.floor(rng() * 400));
      for (const forced of [undefined, 0.5]) {
        const want = oldScan(s, CONTENT, forced);
        const got = scanMachines(s, CONTENT, collectEffects(s, CONTENT), forced);
        close(got.gen, want.gen);
        close(got.use, want.use);
        close(got.efficiency, want.efficiency);
        close(got.dig, want.dig);
        expect([...got.caps.keys()].sort()).toEqual([...want.caps.keys()].sort());
        for (const [layer, byStage] of want.caps) {
          const g = got.caps.get(layer)!;
          expect([...g.keys()].sort()).toEqual([...byStage.keys()].sort());
          for (const [stage, v] of byStage) close(g.get(stage)!, v);
        }
      }
    }
  });

  it("follows pushes, bulk buys, relocation and replaced arrays", () => {
    const s = newGame(0);
    s.depth = 400;
    s.money = 1e30;
    expectSameCounts(s);
    buyMachine(s, CONTENT, "drill", "topsoil");
    buyMachine(s, CONTENT, "belt", "topsoil");
    expectSameCounts(s);
    buyMachines(s, CONTENT, "drill", "bedrock", 37);
    buyMachines(s, CONTENT, "ship-depot", "surface", 5);
    expectSameCounts(s);
    const v = machineIndex(s).version;
    expect(machineIndex(s).version).toBe(v);
    buyMachine(s, CONTENT, "digger", "frontier");
    expect(machineIndex(s).version).not.toBe(v);
    expectSameCounts(s);
    // 取り除く・差し替える（索引は作り直す）
    s.machines.pop();
    expectSameCounts(s);
    s.machines = s.machines.slice(0, 10);
    expectSameCounts(s);
    s.earnedAllTime = 1e30;
    expect(relocate(s)).toBeGreaterThan(0);
    expectSameCounts(s);
    expect(countOf(s, "drill")).toBe(0);
    // 写し（読み込み・structuredClone）にも同じ数え方
    const copy = structuredClone(s);
    buyMachines(copy, CONTENT, "drill", "topsoil", 3);
    expectSameCounts(copy);
    expectSameCounts(s);
  });

  it("follows Game.replaceState (import, 「はじめから」, restore)", () => {
    const g = new Game({ content: CONTENT, state: newGame(0), rng: seededRng(1) });
    g.state.money = 1e9;
    g.buyMachines("drill", "topsoil", 10);
    expect(countOf(g.state, "drill", "topsoil")).toBe(10);
    const other = newGame(0);
    other.machines.push({ id: 1, type: "belt", layer: "topsoil", slot: 0 });
    g.replaceState(other);
    expect(countOf(g.state, "drill")).toBe(0);
    expect(countOf(g.state, "belt", "topsoil")).toBe(1);
    g.replaceState(newGame(5));
    expect(countOf(g.state, "belt")).toBe(0);
  });
});
