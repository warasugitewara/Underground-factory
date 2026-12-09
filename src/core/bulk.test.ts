import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { MAX_BULK, buyMachine, buyMachines, bulkQuote, machinePrice } from "./actions";
import { newGame } from "./state";
import type { GameState } from "./types";

const def = (id: string) => CONTENT.machines.find((m) => m.id === id)!;
const clone = (s: GameState): GameState => structuredClone(s);

/** 岩盤まで開いて、表土・岩盤・地上・最前線にいくつか機械がある状態。 */
function midGame(money: number): GameState {
  const s = newGame(0);
  s.depth = 60;
  s.money = 1e12;
  for (let i = 0; i < 3; i++) buyMachine(s, CONTENT, "drill", "bedrock");
  buyMachine(s, CONTENT, "belt", "bedrock");
  for (let i = 0; i < 2; i++) buyMachine(s, CONTENT, "drill", "topsoil");
  buyMachine(s, CONTENT, "digger", "frontier");
  buyMachine(s, CONTENT, "ship-depot", "surface");
  s.money = money;
  return s;
}

/** 1台ずつ n 回買ったときに買えた台数と、払った値段の合計。 */
function oneByOne(s: GameState, id: string, layer: string, n: number) {
  const before = s.money;
  let bought = 0;
  for (let i = 0; i < n; i++) if (buyMachine(s, CONTENT, id, layer)) bought++;
  return { bought, paid: before - s.money };
}

describe("bulkQuote", () => {
  it.each([
    ["drill", "bedrock", 10],
    ["drill", "topsoil", 100],
    ["ship-depot", "surface", 10],
    ["digger", "frontier", 100],
  ] as const)("the total for %s in %s ×%i is what that many single buys cost", (id, layer, n) => {
    const s = midGame(1e15);
    const q = bulkQuote(s, CONTENT, def(id), layer, n);
    const { bought, paid } = oneByOne(clone(s), id, layer, n);
    expect(bought).toBe(n);
    expect(q).toEqual({ count: n, total: paid, affordable: true });
  });

  it("×1 is the price of one", () => {
    const s = midGame(0);
    const price = machinePrice(s, CONTENT, def("drill"), "bedrock");
    expect(bulkQuote(s, CONTENT, def("drill"), "bedrock", 1)).toEqual({
      count: 1,
      total: price,
      affordable: false,
    });
  });

  it("×10 that cannot all be paid for still shows the total, but is not affordable", () => {
    const full = bulkQuote(midGame(0), CONTENT, def("drill"), "bedrock", 10).total;
    expect(bulkQuote(midGame(full - 1), CONTENT, def("drill"), "bedrock", 10)).toEqual({
      count: 10,
      total: full,
      affordable: false,
    });
    expect(bulkQuote(midGame(full), CONTENT, def("drill"), "bedrock", 10).affordable).toBe(true);
  });

  it("max is as many as single buys would get, with their total", () => {
    for (const money of [50_000, 123_456, 9e6]) {
      const s = midGame(money);
      const q = bulkQuote(s, CONTENT, def("drill"), "bedrock", "max");
      const { bought, paid } = oneByOne(clone(s), "drill", "bedrock", 10_000);
      expect(q.count, String(money)).toBe(bought);
      expect(q.count).toBeGreaterThan(1);
      expect(q.total).toBe(paid);
      expect(q.affordable).toBe(true);
    }
  });

  it("max with nothing affordable shows the price of one, not affordable", () => {
    const s = midGame(10);
    expect(bulkQuote(s, CONTENT, def("drill"), "bedrock", "max")).toEqual({
      count: 1,
      total: machinePrice(s, CONTENT, def("drill"), "bedrock"),
      affordable: false,
    });
  });

  it("max stops at MAX_BULK even with endless money", () => {
    const q = bulkQuote(midGame(Infinity), CONTENT, def("drill"), "topsoil", "max");
    expect(q.count).toBe(MAX_BULK);
    expect(q.affordable).toBe(true);
  });
});

describe("buyMachines", () => {
  it.each([
    ["drill", "bedrock", 10],
    ["belt", "bedrock", 100],
    ["drill", "topsoil", 37],
    ["ship-depot", "surface", 10],
    ["digger", "frontier", 100],
  ] as const)("buying %s in %s ×%i is the same as that many single buys", (id, layer, n) => {
    const a = midGame(1e15);
    const b = clone(a);
    expect(oneByOne(a, id, layer, n).bought).toBe(n);
    expect(buyMachines(b, CONTENT, id, layer, n)).toBe(n);
    expect(b).toEqual(a);
  });

  it("with exactly the total, it buys them all and leaves no money", () => {
    const total = bulkQuote(midGame(0), CONTENT, def("drill"), "bedrock", 10).total;
    const s = midGame(total);
    expect(buyMachines(s, CONTENT, "drill", "bedrock", 10)).toBe(10);
    expect(s.money).toBe(0);
  });

  it("buys none (and changes nothing) when it cannot pay for all of them", () => {
    const total = bulkQuote(midGame(0), CONTENT, def("drill"), "bedrock", 10).total;
    const s = midGame(total - 1);
    const snap = clone(s);
    expect(buyMachines(s, CONTENT, "drill", "bedrock", 10)).toBe(0);
    expect(s).toEqual(snap);
  });

  it("follows the same rules as buyMachine: unlock, open layer, place, home layer", () => {
    const s = midGame(1e15);
    const snap = clone(s);
    expect(buyMachines(s, CONTENT, "smelter", "bedrock", 10)).toBe(10); // 岩盤で解放済み
    const u = clone(snap);
    expect(buyMachines(u, CONTENT, "sorter", "bedrock", 10)).toBe(0); // 未解放
    expect(buyMachines(u, CONTENT, "drill", "iron", 10)).toBe(0); // 層が開いていない
    expect(buyMachines(u, CONTENT, "drill", "surface", 10)).toBe(0);
    expect(buyMachines(u, CONTENT, "digger", "topsoil", 10)).toBe(0);
    expect(buyMachines(u, CONTENT, "nope", "topsoil", 10)).toBe(0);
    expect(u).toEqual(snap);
    u.depth = 900;
    expect(buyMachines(u, CONTENT, "gen-geo", "bedrock", 10)).toBe(0); // マグマ層専用
    expect(buyMachines(u, CONTENT, "gen-geo", "magma", 10)).toBe(10);
  });

  it("ignores counts that are not whole and positive", () => {
    const s = midGame(1e15);
    const snap = clone(s);
    for (const n of [0, -1, 1.5, Number.NaN, Infinity]) {
      expect(buyMachines(s, CONTENT, "drill", "bedrock", n), String(n)).toBe(0);
    }
    expect(s).toEqual(snap);
  });
});
