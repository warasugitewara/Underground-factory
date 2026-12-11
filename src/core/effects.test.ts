import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import type { Effect } from "../content";
import { collectEffects, globalMultiplier, isCatHappy, mult, purchasedEffects } from "./effects";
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
