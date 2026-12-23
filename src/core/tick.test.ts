import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { buyMachine } from "./actions";
import { newGame } from "./state";
import { tick } from "./tick";
import { computeRates, shippedPerSec } from "./rates";

const rng = () => 0.5;

describe("tick", () => {
  it("with no machines only decays mood and advances time", () => {
    const s = newGame(0);
    s.cat.nextFindAt = Infinity; // 猫の見つけものは別のテスト
    const ev = tick(s, CONTENT, 3_600_000, rng);
    expect(s.now).toBe(3_600_000);
    expect(s.stats.playMs).toBe(3_600_000);
    // Ruling BC：この移転のプレイ時間も同じだけ増える（放置の記録は増えない）
    expect(s.stats.runPlayMs).toBe(3_600_000);
    expect(s.stats.awayMs).toBe(0);
    expect(s.stats.runAwayMs).toBe(0);
    expect(s.cat.mood).toBeLessThan(100);
    expect(s.money).toBe(0);
    expect(s.depth).toBe(0);
    expect(ev.newLayers).toEqual([]);
  });
  it("ignores non-positive or non-finite dt", () => {
    const s = newGame(0);
    for (const d of [0, -5, NaN, Infinity]) tick(s, CONTENT, d, rng);
    expect(s.now).toBe(0);
  });
  it("accumulates money = moneyPerSec * dt", () => {
    const s = newGame(0);
    s.money = 1e6;
    for (const id of ["drill", "belt", "smelter"]) buyMachine(s, CONTENT, id, "topsoil");
    buyMachine(s, CONTENT, "ship-depot", "surface");
    s.money = 0;
    const r = computeRates(s, CONTENT);
    tick(s, CONTENT, 10_000, rng);
    expect(r.moneyPerSec).toBeGreaterThan(0);
    {
      expect(s.money).toBeCloseTo(r.moneyPerSec * 10, 5);
      expect(s.earnedAllTime).toBeCloseTo(r.moneyPerSec * 10, 5);
      expect(shippedPerSec(r)).toBeGreaterThan(0);
      expect(s.oreMinedAllTime).toBeCloseTo(shippedPerSec(r) * 10, 5);
    }
    expect(s.now).toBe(10_000);
  });
  it("digs by digMetersPerSec x dt (hardness divided once) inside a layer", () => {
    const s = newGame(0);
    s.money = 1e6;
    for (let i = 0; i < 5; i++) buyMachine(s, CONTENT, "digger", "frontier");
    s.depth = 60; // 岩盤の層の中
    s.money = 0;
    const r = computeRates(s, CONTENT);
    tick(s, CONTENT, 10_000, rng);
    expect(s.depth - 60).toBeCloseTo(r.digMetersPerSec * 10, 6);
  });
});
