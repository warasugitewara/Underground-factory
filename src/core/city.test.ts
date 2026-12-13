import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import {
  cityComplete,
  cityEffects,
  cityRemaining,
  cityUnlocked,
  currentCityStage,
  pourCity,
} from "./city";
import { globalMultiplier, collectEffects, mult } from "./effects";
import { Game, seededRng } from "./game";
import { offlineCapMs } from "./offline";
import { relocate } from "./prestige";
import { ratesFor } from "./rates";
import { newGame } from "./state";
import type { GameState } from "./types";

const C = CONTENT;
const COST = C.city.map((d) => d.cost);

/** 2周目（移転1回）で、お金 money を持っている。 */
function second(money: number): GameState {
  const s = newGame(1_000);
  s.stats.relocations = 1;
  s.money = money;
  return s;
}

describe("factory city: when it opens", () => {
  it("is closed in the first run, and pouring does nothing there", () => {
    const s = newGame(0);
    s.money = 1e12;
    expect(cityUnlocked(s)).toBe(false);
    expect(pourCity(s, C, 1e11)).toBeNull();
    expect(s.money).toBe(1e12);
    expect(s.city.poured).toBe(0);
  });

  it("opens after the first relocation, and stays open once something is built", () => {
    expect(cityUnlocked(second(0))).toBe(true);
    const s = newGame(0);
    s.city.built = 1;
    expect(cityUnlocked(s)).toBe(true);
  });
});

describe("factory city: pouring money", () => {
  it("adds up partial pours, and never takes more than the money or what is left", () => {
    const s = second(COST[0]! * 0.3);
    expect(pourCity(s, C, COST[0]! * 0.1)).toEqual({
      poured: COST[0]! * 0.1,
      completed: null,
      cleared: false,
    });
    expect(s.city.poured).toBeCloseTo(COST[0]! * 0.1);
    // 持っているより多く頼んでも、持っている分だけ
    const r = pourCity(s, C, 1e30)!;
    expect(r.poured).toBeCloseTo(COST[0]! * 0.2);
    expect(s.money).toBeCloseTo(0);
    expect(s.city.poured).toBeCloseTo(COST[0]! * 0.3);
    expect(cityRemaining(s, C)).toBeCloseTo(COST[0]! * 0.7);
    // お金が無ければ何もしない
    expect(pourCity(s, C, 100)).toBeNull();
    // 残りより多く持っていても、残りまで（あまりは次の段階に入れない）
    s.money = COST[0]! * 10;
    const done = pourCity(s, C, s.money)!;
    expect(done.completed).toBe(0);
    expect(done.poured).toBeCloseTo(COST[0]! * 0.7);
    expect(s.money).toBeCloseTo(COST[0]! * 9.3);
    expect(s.city).toMatchObject({ built: 1, poured: 0 });
  });

  it("ignores bad amounts", () => {
    const s = second(1e12);
    for (const bad of [0, -5, Number.NaN]) expect(pourCity(s, C, bad)).toBeNull();
    expect(s.money).toBe(1e12);
  });

  it("opens the next stage when one is done, and clears after the last", () => {
    const s = second(0);
    s.stats.playMs = 7_000_000;
    for (let i = 0; i < COST.length; i++) {
      expect(currentCityStage(s, C)).toBe(i);
      s.money = COST[i]!;
      const r = pourCity(s, C, s.money)!;
      expect(r.completed).toBe(i);
      expect(r.cleared).toBe(i === COST.length - 1);
    }
    expect(currentCityStage(s, C)).toBeNull();
    expect(cityComplete(s, C)).toBe(true);
    expect(cityRemaining(s, C)).toBe(0);
    expect(pourCity(s, C, 1)).toBeNull();
    expect(s.city).toMatchObject({
      built: 5,
      poured: 0,
      clearedAtPlayMs: 7_000_000,
      bestClearMs: 7_000_000,
    });
  });

  it("finishes a stage without paying when a loaded save already reached its cost", () => {
    const s = second(500);
    s.city.poured = COST[0]!;
    expect(pourCity(s, C, 500)).toEqual({ poured: 0, completed: 0, cleared: false });
    expect(s.money).toBe(500);
    expect(s.city.built).toBe(1);
  });

  it("records the clear once, and keeps the shorter time", () => {
    const s = second(0);
    s.city = { built: 4, poured: 0, clearedAtPlayMs: 9_000, bestClearMs: 9_000 };
    s.stats.playMs = 5_000;
    s.money = COST[4]!;
    // 2回目の完成（読み込んだ記録がある）では「完成！」は出さないが、短いほうを残す
    expect(pourCity(s, C, s.money)!.cleared).toBe(false);
    expect(s.city).toMatchObject({ clearedAtPlayMs: 9_000, bestClearMs: 5_000 });
  });
});

describe("factory city: rewards", () => {
  const built = (n: number) => {
    const s = second(0);
    s.city.built = n;
    return s;
  };

  it("gives each stage's reward once it is built", () => {
    const base = built(0);
    expect(cityEffects(base, C)).toEqual([]);
    expect(offlineCapMs(built(1), C)).toBeCloseTo(offlineCapMs(base, C) * 1.5);
    expect(offlineCapMs(base, C)).toBeCloseTo(BALANCE.offlineCapHours * 3_600_000);
    expect(globalMultiplier(built(2), C) / globalMultiplier(base, C)).toBeCloseTo(1.1);
    const ship = (s: GameState) => mult(collectEffects(s, C), { kind: "stage", stage: "ship" });
    expect(ship(built(3)) / ship(base)).toBeCloseTo(2);
    const power = (s: GameState) => mult(collectEffects(s, C), { kind: "powerUse" });
    expect(power(built(4)) / power(base)).toBeCloseTo(0.8);
    expect(globalMultiplier(built(5), C) / globalMultiplier(base, C)).toBeCloseTo(1.1 * 1.25);
  });

  it("keeps progress and rewards through a relocation", () => {
    const s = second(0);
    s.city = { built: 2, poured: 123, clearedAtPlayMs: null, bestClearMs: null };
    s.earnedAllTime = 1e20;
    const g = globalMultiplier(s, C);
    expect(relocate(s)).toBeGreaterThan(0);
    expect(s.city).toEqual({ built: 2, poured: 123, clearedAtPlayMs: null, bestClearMs: null });
    // 設計図が増えた分を除いても、都市の ×1.1 は残っている
    expect(cityEffects(s, C)).toHaveLength(2);
    expect(globalMultiplier(s, C)).toBeGreaterThanOrEqual(g);
  });

  it("recomputes the rates when a stage is built", () => {
    const s = second(0);
    const a = ratesFor(s, C);
    expect(ratesFor(s, C)).toBe(a);
    s.city.built = 2;
    expect(ratesFor(s, C)).not.toBe(a);
  });
});

describe("Game.pourCity", () => {
  it("tells the HUD when a stage is built and when the city is cleared", () => {
    const s = second(0);
    s.city.built = 4;
    s.stats.playMs = 42_000;
    const g = new Game({ content: C, state: s, rng: seededRng(1) });
    const stages: number[] = [];
    const clears: number[] = [];
    let changes = 0;
    g.on("cityStage", (n) => stages.push(n));
    g.on("cityClear", (ms) => clears.push(ms));
    g.on("change", () => changes++);
    s.money = COST[4]! / 2;
    expect(g.pourCity(s.money)!.completed).toBeNull();
    expect(stages).toEqual([]);
    s.money = COST[4]!;
    g.pourCity(s.money);
    expect(stages).toEqual([4]);
    expect(clears).toEqual([42_000]);
    expect(changes).toBeGreaterThanOrEqual(2);
    expect(g.pourCity(1)).toBeNull();
  });
});
