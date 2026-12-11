import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { Game, seededRng } from "./game";
import { computeRates, ratesFor } from "./rates";
import { newGame } from "./state";
import type { GameState } from "./types";

/** 中くらいの工場：数層ぶんの機械と、効果がいくつか。 */
function factory(): GameState {
  const s = newGame(0);
  s.depth = 400;
  s.money = 1e30;
  s.cat.mood = 100;
  const put = (type: string, layer: string, n: number) => {
    for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
  };
  put("drill", "topsoil", 5);
  put("belt", "topsoil", 3);
  put("smelter", "topsoil", 2);
  put("drill", "bedrock", 4);
  put("belt", "bedrock", 4);
  put("gen-coal", "topsoil", 1);
  put("ship-depot", "surface", 3);
  put("digger", "frontier", 2);
  return s;
}

/** 毎回なにも使い回さずに計算した値と、まったく同じか（最後の桁まで）。 */
const expectFresh = (s: GameState) =>
  expect(ratesFor(s, CONTENT)).toStrictEqual(computeRates(structuredClone(s), CONTENT));

describe("ratesFor (one rates computation per state change)", () => {
  it("returns the same object while nothing the rates read has changed", () => {
    const s = factory();
    const r = ratesFor(s, CONTENT);
    s.money += 123;
    s.now += 50;
    s.stats.clicks++;
    s.depth += 0.001; // 同じ層の中
    expect(ratesFor(s, CONTENT)).toBe(r);
    expectFresh(s);
  });

  it.each<[string, (s: GameState) => void]>([
    [
      "a machine is added",
      (s) => s.machines.push({ id: 999, type: "drill", layer: "topsoil", slot: 9 }),
    ],
    ["the machine list is replaced", (s) => (s.machines = s.machines.slice(1))],
    ["an upgrade is bought", (s) => s.upgrades.push(CONTENT.upgrades[0]!.id)],
    ["a cat upgrade is bought", (s) => s.cat.upgrades.push(CONTENT.catUpgrades[0]!.id)],
    [
      "a blueprint upgrade is bought",
      (s) => s.blueprints.upgrades.push(CONTENT.blueprintUpgrades[0]!.id),
    ],
    ["blueprints are gained", (s) => (s.blueprints.total += 3)],
    ["a machine is levelled", (s) => (s.machineLevels.drill = (s.machineLevels.drill ?? 0) + 1)],
    ["an achievement is reached", (s) => s.achievements.push("machines-1")],
    [
      "the cat falls below the bonus threshold",
      (s) => (s.cat.mood = BALANCE.catBonusThreshold - 1),
    ],
    ["a frenzy starts", (s) => s.fever.active.push({ kind: "frenzy", endsAt: s.now + 10_000 })],
    [
      "a drill rush starts",
      (s) => s.fever.active.push({ kind: "drillRush", endsAt: s.now + 10_000 }),
    ],
    [
      "a stage special starts",
      (s) => s.fever.specials.push({ stage: "transport", mul: 2, endsAt: s.now + 10_000 }),
    ],
    [
      "the dig reaches the next layer",
      (s) => (s.depth = CONTENT.layers.find((l) => l.startDepth > s.depth)!.startDepth),
    ],
  ])("recomputes when %s", (_, change) => {
    const s = factory();
    const r = ratesFor(s, CONTENT);
    change(s);
    expect(ratesFor(s, CONTENT)).not.toBe(r);
    expectFresh(s);
  });

  it("recomputes when an achievement is reached while a kitten upgrade is owned (more milk)", () => {
    const s = factory();
    s.achievements = CONTENT.achievements.slice(0, 5).map((a) => a.id);
    s.upgrades.push("kitten-1");
    const r = ratesFor(s, CONTENT);
    s.achievements.push(CONTENT.achievements[5]!.id);
    const r2 = ratesFor(s, CONTENT);
    expect(r2).not.toBe(r);
    // 実績の +1% と、ミルクが 4% 増えた子猫の分（1 + 0.24×0.1）/（1 + 0.20×0.1）
    expect(r2.moneyPerSec / r.moneyPerSec).toBeCloseTo((1.06 / 1.05) * (1.024 / 1.02), 12);
    expectFresh(s);
  });

  it("recomputes when a fever runs out with time", () => {
    const s = factory();
    s.fever.active.push({ kind: "frenzy", endsAt: s.now + 100 });
    const during = ratesFor(s, CONTENT);
    s.now += 100;
    expect(ratesFor(s, CONTENT)).not.toBe(during);
    expectFresh(s);
  });

  it("recomputes when a stage special runs out with time, and when one is extended to a larger mul", () => {
    const s = factory();
    s.fever.specials.push({ stage: "mine", mul: 1.9, endsAt: s.now + 100 });
    const during = ratesFor(s, CONTENT);
    s.fever.specials[0]!.mul = 2.5;
    const bigger = ratesFor(s, CONTENT);
    expect(bigger).not.toBe(during);
    expectFresh(s);
    s.now += 100;
    expect(ratesFor(s, CONTENT)).not.toBe(bigger);
    expectFresh(s);
  });

  it("a frame's tick and the HUD/map share one computation", () => {
    const g = new Game({ content: CONTENT, state: factory(), rng: () => 0.5 });
    g.advance(0);
    g.advance(100); // 最初のティックで実績が付く（レートが変わる）
    const r = g.rates();
    g.advance(200); // 次のティック：深さもお金も進むが、レートの元は変わらない
    expect(g.state.stats.playMs).toBe(200);
    expect(g.rates()).toBe(r);
    expectFresh(g.state);
  });

  it("matches a fresh computation after every step of random play", () => {
    const rng = seededRng(3);
    const g = new Game({ content: CONTENT, state: factory(), rng: seededRng(9) });
    let now = 0;
    g.advance(now);
    const types = CONTENT.machines.map((m) => m.id);
    for (let i = 0; i < 400; i++) {
      const k = rng();
      if (k < 0.4) g.advance((now += 100 + Math.floor(rng() * 400)));
      else if (k < 0.45) g.advance((now += 60_000)); // 留守
      else if (k < 0.65) {
        const layers = ["topsoil", "bedrock", "iron", "surface", "frontier"];
        g.buyMachines(
          types[Math.floor(rng() * types.length)]!,
          layers[Math.floor(rng() * 5)]!,
          1 + Math.floor(rng() * 5),
        );
      } else if (k < 0.75)
        g.buyUpgrade(CONTENT.upgrades[Math.floor(rng() * CONTENT.upgrades.length)]!.id);
      else if (k < 0.8) g.feedCat();
      else if (k < 0.85) g.click();
      else if (k < 0.9) g.state.cat.mood = rng() * 100;
      else if (k < 0.93) g.state.fever.active.push({ kind: "frenzy", endsAt: g.state.now + 300 });
      else if (k < 0.95) g.levelMachine("drill");
      else if (k < 0.97) g.state.earnedAllTime += 1e20;
      else if (k < 0.98) g.relocate();
      else g.replaceState(i % 2 ? factory() : newGame(now));
      g.state.money = Math.max(g.state.money, 1e25);
      expect(g.rates()).toStrictEqual(computeRates(structuredClone(g.state), CONTENT));
    }
  });
});
