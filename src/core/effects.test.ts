import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import type { Effect } from "../content";
import {
  collectEffects,
  globalMultiplier,
  isCatHappy,
  milk,
  mult,
  purchasedEffects,
} from "./effects";
import { newGame } from "./state";
import { SAVE_VERSION } from "./types";

describe("newGame", () => {
  it("creates the initial state", () => {
    const s = newGame(1000);
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.now).toBe(1000);
    expect(s.savedAt).toBe(1000);
    expect(s.money).toBe(0);
    expect(s.depth).toBe(0);
    expect(s.cat.mood).toBe(100);
    expect(s.cat.lastFedAt).toBe(0);
    expect(s.fever.nextSpawnAt).toBe(1000 + 180_000);
    expect(s.nextMachineId).toBe(1);
  });
});

describe("effects", () => {
  it("mult multiplies matching effects only", () => {
    const e: Effect[] = [
      { target: { kind: "machine", id: "drill" }, mul: 1.25 },
      { target: { kind: "machine", id: "belt" }, mul: 2 },
      { target: { kind: "global" }, mul: 1.1 },
    ];
    expect(mult(e, { kind: "machine", id: "drill" })).toBeCloseTo(1.25);
    expect(mult(e, { kind: "stage", stage: "mine" })).toBe(1);
  });
  it("cat happy gives +10% global, sad gives none", () => {
    const s = newGame(0);
    s.cat.mood = 82;
    expect(isCatHappy(s)).toBe(true);
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(1.1);
    s.cat.mood = 10;
    expect(isCatHappy(s)).toBe(false);
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(1);
  });
  it("machine level 3 gives 1.03 on that machine", () => {
    const s = newGame(0);
    s.cat.mood = 0;
    s.machineLevels = { drill: 3 };
    expect(mult(collectEffects(s, CONTENT), { kind: "machine", id: "drill" })).toBeCloseTo(1.03);
  });
  it("blueprints total 5 and 2 achievements give 1.05 * 1.02 global", () => {
    const s = newGame(0);
    s.cat.mood = 0;
    s.blueprints.total = 5;
    s.achievements = ["a", "b"];
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(1.05 * 1.02);
  });
  it("active frenzy multiplies global by 7, drillRush click by 20", () => {
    const s = newGame(0);
    s.cat.mood = 0;
    s.fever.active = [
      { kind: "frenzy", endsAt: 99 },
      { kind: "drillRush", endsAt: 99 },
    ];
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(7);
    expect(mult(collectEffects(s, CONTENT), { kind: "click" })).toBeCloseTo(20);
  });
  it("owned upgrades apply their effects", () => {
    const s = newGame(0);
    s.cat.mood = 0;
    s.upgrades = ["drill-1"];
    expect(mult(collectEffects(s, CONTENT), { kind: "machine", id: "drill" })).toBeCloseTo(2);
  });
  it("cat bonus upgrade scales the happy bonus", () => {
    const s = newGame(0);
    s.cat.upgrades = ["cat-bonus-1"];
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(1 + 0.1 * 1.5);
  });
});

describe("expired fevers", () => {
  it("a frenzy with endsAt <= now gives no x7", () => {
    const s = newGame(1000);
    s.cat.mood = 0;
    s.fever.active = [{ kind: "frenzy", endsAt: 1000 }];
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(1);
    s.fever.active = [{ kind: "frenzy", endsAt: 1001 }];
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(7);
  });
});

describe("purchasedEffects", () => {
  it("is the bought part of collectEffects (upgrades, cat, blueprints, machine levels), in the same order", () => {
    const s = newGame(0);
    s.upgrades = [CONTENT.upgrades[0]!.id, CONTENT.upgrades[1]!.id];
    s.cat.upgrades = [CONTENT.catUpgrades[0]!.id];
    s.blueprints = { total: 5, unspent: 0, upgrades: [CONTENT.blueprintUpgrades[0]!.id] };
    s.machineLevels = { drill: 3, belt: 0 };
    s.achievements = ["machines-1"];
    const bought = purchasedEffects(s, CONTENT);
    const expected = [
      ...CONTENT.upgrades[0]!.effects,
      ...CONTENT.upgrades[1]!.effects,
      ...CONTENT.catUpgrades[0]!.effects,
      ...CONTENT.blueprintUpgrades[0]!.effects,
      { target: { kind: "machine", id: "drill" }, mul: 1.03 },
    ];
    expect(bought).toEqual(expected);
    // collectEffects はその後ろに設計図・実績・猫・フィーバーの分を足す
    expect(collectEffects(s, CONTENT).slice(0, bought.length)).toEqual(bought);
  });
});

describe("cat milk and kitten upgrades", () => {
  /** 実績を n 個持った状態（id は中身を問わない：数だけで決まる）。 */
  const withAchievements = (n: number) => {
    const s = newGame(0);
    s.achievements = CONTENT.achievements.slice(0, n).map((a) => a.id);
    return s;
  };

  it("milk is the achievement count × 4% (0 → 0, 25 → 100%)", () => {
    expect(BALANCE.milkPerAchievement).toBe(0.04);
    expect(milk(withAchievements(0))).toBe(0);
    expect(milk(withAchievements(25))).toBeCloseTo(1, 12);
  });

  it("kitten-1 with 25 achievements multiplies global by 1.10 on top of the other multipliers", () => {
    const s = withAchievements(25);
    s.upgrades = ["global-1"];
    const before = globalMultiplier(s, CONTENT);
    s.upgrades.push("kitten-1");
    expect(globalMultiplier(s, CONTENT) / before).toBeCloseTo(1.1, 12);
    // 実績の +1%/個 はそのまま（ミルクとは別に効く）
    expect(collectEffects(s, CONTENT)).toContainEqual({
      target: { kind: "global" },
      mul: 1 + BALANCE.achievementBonus * 25,
    });
  });

  it("owning kitten-1 and kitten-2 multiplies (1.10 × 1.125)", () => {
    const s = withAchievements(25);
    const before = globalMultiplier(s, CONTENT);
    s.upgrades = ["kitten-1", "kitten-2"];
    expect(globalMultiplier(s, CONTENT) / before).toBeCloseTo(1.1 * 1.125, 12);
  });

  it("grows with the milk: the same kitten gives more with more achievements", () => {
    const at = (n: number) => {
      const s = withAchievements(n);
      const base = globalMultiplier(s, CONTENT);
      s.upgrades = ["kitten-5"];
      return globalMultiplier(s, CONTENT) / base;
    };
    expect(at(25)).toBeCloseTo(1.2, 12);
    expect(at(36)).toBeCloseTo(1 + 1.44 * 0.2, 12);
  });

  it("the five kittens: k 0.10–0.20, costs ×100 apart (kitten-5 ×10000), unlocked by 5–20 and 30 achievements", () => {
    const ks = CONTENT.upgrades.filter((u) => u.id.startsWith("kitten-"));
    expect(ks.map((u) => u.id)).toEqual([
      "kitten-1",
      "kitten-2",
      "kitten-3",
      "kitten-4",
      "kitten-5",
    ]);
    expect(ks.map((u) => u.effects)).toEqual(
      [0.1, 0.125, 0.15, 0.175, 0.2].map((k) => [
        { target: { kind: "global" }, mul: 1, perMilk: k },
      ]),
    );
    expect(ks.map((u) => u.cost)).toEqual([5e4, 5e6, 5e8, 5e10, 5e14]);
    expect(ks.map((u) => u.unlock)).toEqual([5, 10, 15, 20, 30].map((n) => ({ achievements: n })));
    // 鉱脈探知機のすぐ後ろ
    const ids = CONTENT.upgrades.map((u) => u.id);
    expect(ids.indexOf("kitten-1")).toBe(ids.indexOf("fever-often") + 1);
  });
});
