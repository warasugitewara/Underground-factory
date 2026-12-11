import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import {
  buyMachines,
  machinePrice,
  mergeCost,
  mergeGroups,
  mergeMachines,
  mergeQuote,
  ownedCount,
} from "./actions";
import { collectEffects } from "./effects";
import { countOf, machineIndex, stageCountAt, tierCountsAt, unitTotal } from "./machine-index";
import { computeRates, ratesAfterBuying, ratesFor, scanMachines } from "./rates";
import { newGame } from "./state";
import { tierOf, unitsOf } from "./tier";
import type { GameState } from "./types";

const c = CONTENT;
const def = (id: string) => c.machines.find((m) => m.id === id)!;

/** 深い層まで開いて、お金のたくさんある状態。 */
function rich(): GameState {
  const s = newGame(0);
  s.depth = 400;
  s.money = 1e30;
  return s;
}

const caps = (s: GameState) => scanMachines(s, c, collectEffects(s, c));
const close = (a: number, b: number) =>
  expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(a), Math.abs(b)));

describe("machine tiers (I2)", () => {
  it("merges 10 → 1 改良型: units unchanged, output ×1.2 and power ×0.8 for those, money down by the cost", () => {
    const s = rich();
    buyMachines(s, c, "smelter", "topsoil", 12);
    buyMachines(s, c, "smelter", "bedrock", 3);
    const before = caps(s);
    const cost = mergeCost(s, c, def("smelter"), "topsoil", 2);
    expect(cost).toBe(2 * machinePrice(s, c, def("smelter"), "topsoil"));
    const money = s.money;
    expect(mergeMachines(s, c, "smelter", "topsoil", 2, 1)).toBe(1);
    expect(s.money).toBe(money - cost);
    expect(s.machines.filter((m) => m.layer === "topsoil")).toHaveLength(3);
    expect(ownedCount(s, "smelter", "topsoil")).toBe(12);
    expect(ownedCount(s, "smelter")).toBe(15);
    expect(unitTotal(s)).toBe(15);
    const after = caps(s);
    const unit = before.caps.get("topsoil")!.get("smelt")! / 12;
    close(after.caps.get("topsoil")!.get("smelt")!, unit * (2 + 10 * BALANCE.tierOutputBonus));
    // ほかの層は変わらない
    expect(after.caps.get("bedrock")!.get("smelt")).toBe(before.caps.get("bedrock")!.get("smelt"));
    const each = before.use / 15;
    close(after.use, each * (5 + 10 * BALANCE.tierPowerMul));
  });

  it("the merged machine takes the lowest slots, keeps the smallest slot and gets a new id", () => {
    const s = rich();
    buyMachines(s, c, "belt", "topsoil", 13);
    const next = s.nextMachineId;
    mergeMachines(s, c, "belt", "topsoil", 2, 1);
    const belts = s.machines.filter((m) => m.type === "belt");
    expect(belts.map((m) => [m.slot, m.tier])).toEqual([
      [10, undefined],
      [11, undefined],
      [12, undefined],
      [0, 2],
    ]);
    expect(belts.at(-1)!.id).toBe(next);
    expect(s.nextMachineId).toBe(next + 1);
    // id の順のまま（短い形のセーブでまとめられる）
    for (let i = 1; i < s.machines.length; i++) {
      expect(s.machines[i]!.id).toBeGreaterThan(s.machines[i - 1]!.id);
    }
  });

  it("does not make the next machine cheaper (prices follow units)", () => {
    const s = rich();
    buyMachines(s, c, "drill", "topsoil", 20);
    const price = machinePrice(s, c, def("drill"), "topsoil");
    expect(mergeMachines(s, c, "drill", "topsoil", 2, 2)).toBe(2);
    expect(machinePrice(s, c, def("drill"), "topsoil")).toBe(price);
    // 次に買う機械の slot も台数分から（まとめた機械と重ならない）
    buyMachines(s, c, "drill", "topsoil", 1);
    expect(s.machines.at(-1)!.slot).toBe(20);
    expect(stageCountAt(s, c, "topsoil", "mine")).toBe(21);
  });

  it("cannot merge 9, nor across layers, nor cat machines, nor without money", () => {
    const s = rich();
    buyMachines(s, c, "belt", "topsoil", 9);
    buyMachines(s, c, "belt", "bedrock", 9);
    expect(mergeGroups(s, c, "belt", "topsoil", 2)).toBe(0);
    expect(mergeMachines(s, c, "belt", "topsoil", 2, 1)).toBe(0);
    expect(mergeMachines(s, c, "belt", "bedrock", 2, 1)).toBe(0);
    expect(s.machines).toHaveLength(18);
    buyMachines(s, c, "belt", "topsoil", 1);
    expect(mergeMachines(s, c, "belt", "bedrock", 2, 1)).toBe(0);
    s.money = mergeCost(s, c, def("belt"), "topsoil", 2) - 1;
    expect(mergeMachines(s, c, "belt", "topsoil", 2, 1)).toBe(0);
    s.money += 1;
    expect(mergeMachines(s, c, "belt", "topsoil", 2, 1)).toBe(1);
    expect(s.money).toBe(0);
    expect(s.machines.filter((m) => m.layer === "bedrock").every((m) => tierOf(m) === 1)).toBe(
      true,
    );
    const cat = c.machines.find((m) => m.stage === "cat")!;
    s.money = 1e30;
    buyMachines(s, c, cat.id, "surface", 10);
    expect(mergeGroups(s, c, cat.id, "surface", 2)).toBe(0);
    expect(mergeMachines(s, c, cat.id, "surface", 2, 1)).toBe(0);
  });

  it("bulk merges are limited by the groups there and by money", () => {
    const s = rich();
    buyMachines(s, c, "drill", "topsoil", 35);
    const d = def("drill");
    const one = mergeCost(s, c, d, "topsoil", 2);
    expect(mergeQuote(s, c, d, "topsoil", 2, 10)).toEqual({
      count: 3,
      total: 3 * one,
      affordable: true,
      groups: 3,
    });
    expect(mergeQuote(s, c, d, "topsoil", 2, "max").count).toBe(3);
    expect(mergeQuote(s, c, d, "topsoil", 2, 1).count).toBe(1);
    s.money = 2.5 * one;
    expect(mergeQuote(s, c, d, "topsoil", 2, 10)).toEqual({
      count: 2,
      total: 2 * one,
      affordable: true,
      groups: 3,
    });
    expect(mergeMachines(s, c, "drill", "topsoil", 2, 3)).toBe(0);
    expect(mergeMachines(s, c, "drill", "topsoil", 2, 2)).toBe(2);
    s.money = one / 2;
    expect(mergeQuote(s, c, d, "topsoil", 2, "max")).toEqual({
      count: 1,
      total: one,
      affordable: false,
      groups: 1,
    });
    expect(mergeQuote(s, c, d, "topsoil", 3, 1).groups).toBe(0);
    expect(mergeQuote(s, c, d, "topsoil", 3, 1).affordable).toBe(false);
  });

  it("10 改良型 make one 上位型 (100 units, output ×1.2², power ×0.8², cost 20×)", () => {
    const s = rich();
    buyMachines(s, c, "cart", "bedrock", 105);
    expect(mergeMachines(s, c, "cart", "bedrock", 3, 1)).toBe(0);
    expect(mergeMachines(s, c, "cart", "bedrock", 2, 10)).toBe(10);
    expect(tierCountsAt(s, "cart", "bedrock")).toEqual([5, 10, 0]);
    const before = caps(s);
    const cost = mergeCost(s, c, def("cart"), "bedrock", 3);
    expect(cost).toBe(20 * machinePrice(s, c, def("cart"), "bedrock"));
    const money = s.money;
    expect(mergeMachines(s, c, "cart", "bedrock", 3, 1)).toBe(1);
    expect(s.money).toBe(money - cost);
    expect(tierCountsAt(s, "cart", "bedrock")).toEqual([5, 0, 1]);
    const top = s.machines.find((m) => m.tier === 3)!;
    expect(unitsOf(top)).toBe(100);
    expect(top.slot).toBe(0);
    expect(countOf(s, "cart", "bedrock")).toBe(105);
    const after = caps(s);
    const unit = before.caps.get("bedrock")!.get("transport")! / (5 + 100 * 1.2);
    close(after.caps.get("bedrock")!.get("transport")!, unit * (5 + 100 * 1.2 * 1.2));
    const each = before.use / (5 + 100 * 0.8);
    close(after.use, each * (5 + 100 * 0.8 * 0.8));
  });

  it("keeps the index right after a merge, and the rates memo notices it", () => {
    const s = rich();
    buyMachines(s, c, "belt", "topsoil", 25);
    buyMachines(s, c, "drill", "topsoil", 4);
    const r0 = ratesFor(s, c);
    const v = machineIndex(s).version;
    mergeMachines(s, c, "belt", "topsoil", 2, 2);
    expect(machineIndex(s).version).not.toBe(v);
    expect(countOf(s, "belt", "topsoil")).toBe(25);
    expect(countOf(s, "drill", "topsoil")).toBe(4);
    expect(tierCountsAt(s, "belt", "topsoil")).toEqual([5, 2, 0]);
    expect(unitTotal(s)).toBe(29);
    // 一覧をなめた数え方と同じ
    const scan = (type: string) =>
      s.machines.filter((m) => m.type === type).reduce((a, m) => a + unitsOf(m), 0);
    expect(countOf(s, "belt")).toBe(scan("belt"));
    expect(machineIndex(s).tiered.get("belt")?.get("topsoil")).toEqual([2, 0]);
    const r1 = ratesFor(s, c);
    expect(r1).not.toBe(r0);
    expect(r1).toEqual(computeRates(s, c));
    // 足したあとの追加も索引に入る
    buyMachines(s, c, "belt", "topsoil", 1);
    expect(tierCountsAt(s, "belt", "topsoil")).toEqual([6, 2, 0]);
  });

  it("the merge preview equals the rates after really merging", () => {
    const s = rich();
    buyMachines(s, c, "drill", "topsoil", 40);
    buyMachines(s, c, "belt", "topsoil", 30);
    buyMachines(s, c, "smelter", "topsoil", 20);
    buyMachines(s, c, "ship-depot", "surface", 30);
    for (const [type, layer, tier, n] of [
      ["smelter", "topsoil", 2, 2],
      ["belt", "topsoil", 2, 3],
      ["ship-depot", "surface", 2, 1],
    ] as const) {
      const preview = ratesAfterBuying(s, c, { type, layer, n: 0, merge: { tier, count: n } });
      expect(mergeMachines(s, c, type, layer, tier, n)).toBe(n);
      expect(computeRates(s, c)).toEqual(preview);
    }
  });
});
