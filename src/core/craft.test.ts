// 部品と自動クラフト（I6）。
import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import {
  buyPartUpgrade,
  buyWorkshop,
  craftRate,
  planCraft,
  runCraft,
  setCraft,
  workshopCost,
} from "./craft";
import { purchasedEffects } from "./effects";
import { Game, seededRng } from "./game";
import { applyOffline } from "./offline";
import { relocate } from "./prestige";
import { partUpgradeGain } from "./purchase-gain";
import { computeRates } from "./rates";
import { newGame } from "./state";
import { tick } from "./tick";
import type { GameState } from "./types";

/** 鉄と金の層で、延べ棒を 20 個/秒ずつ作って売っている工場（猫の機嫌は 0）。 */
function factory(): GameState {
  const s = newGame(0);
  s.depth = 350;
  s.cat.mood = 0;
  s.fever.nextSpawnAt = 1e15;
  s.cat.nextFindAt = 1e15;
  const add = (type: string, layer: string, n: number) => {
    for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
  };
  for (const l of ["iron", "gold"]) {
    add("drill", l, 20);
    add("belt", l, 20);
    add("smelter", l, 10);
    add("gen-coal", l, 4);
  }
  add("ship-depot", "surface", 30);
  return s;
}

describe("workshop", () => {
  it("needs the depth and the money; the first level starts making gears", () => {
    const s = factory();
    s.depth = BALANCE.craft.depth - 1;
    s.money = 1e12;
    expect(buyWorkshop(s, CONTENT)).toBe(false);
    s.depth = BALANCE.craft.depth;
    s.money = BALANCE.craft.levelCost - 1;
    expect(buyWorkshop(s, CONTENT)).toBe(false);
    s.money = BALANCE.craft.levelCost;
    expect(buyWorkshop(s, CONTENT)).toBe(true);
    expect(s.money).toBe(0);
    expect(s.craft.level).toBe(1);
    expect(s.craft.make).toEqual(["gear"]);
  });
  it("gets pricier per level and stops at the top", () => {
    expect(workshopCost(1)).toBe(BALANCE.craft.levelCost * BALANCE.craft.levelCostGrowth);
    expect(workshopCost(BALANCE.craft.maxLevel)).toBeNull();
    expect(craftRate(4)).toBe(4 * BALANCE.craft.ratePerLevel);
  });
  it("turning parts on and off keeps the content order", () => {
    const s = factory();
    expect(setCraft(s, CONTENT, "core", true)).toBe(true);
    expect(setCraft(s, CONTENT, "gear", true)).toBe(true);
    expect(setCraft(s, CONTENT, "gear", true)).toBe(false);
    expect(s.craft.make).toEqual(["gear", "core"]);
    expect(setCraft(s, CONTENT, "nope", true)).toBe(false);
    expect(setCraft(s, CONTENT, "gear", false)).toBe(true);
    expect(s.craft.make).toEqual(["core"]);
  });
});

describe("planCraft", () => {
  it("does nothing without a workshop or without a chosen part", () => {
    const s = factory();
    const r = computeRates(s, CONTENT);
    expect(runCraft(s, CONTENT, r, 10)).toBe(0);
    s.craft.level = 1;
    expect(runCraft(s, CONTENT, r, 10)).toBe(0);
    expect(s.craft.stock).toEqual({});
  });
  it("shares the workshop between parts and makes missing sub parts on the spot", () => {
    const s = factory();
    s.craft.level = 2; // 1回/秒
    s.craft.make = ["gear", "circuit"];
    const r = computeRates(s, CONTENT);
    const price = (layer: string) => {
      const l = r.lines.find((x) => x.layer === layer)!;
      return l.moneyPerSec / l.ingot;
    };
    const p = planCraft(s, CONTENT, r, 10);
    // 10回を半分ずつ：回路は自分の1回と歯車2回で3回なので 5/3 個、歯車は 5 個
    expect(p.crafts).toBeCloseTo(10, 9);
    expect(p.delta.circuit).toBeCloseTo(5 / 3, 9);
    expect(p.delta.gear).toBeCloseTo(5, 9);
    expect(p.ingots.iron).toBeCloseTo(10 * (5 + 10 / 3), 6);
    expect(p.ingots.gold).toBeCloseTo((10 * 5) / 3, 6);
    // 使った延べ棒は売らない：そのぶんのお金（延べ棒しか出していないラインなので、1個の値段はお金/延べ棒）
    expect(price("iron")).toBeCloseTo(CONTENT.layers.find((l) => l.id === "iron")!.ingotValue, 6);
    expect(p.cost).toBeCloseTo(p.ingots.iron! * price("iron") + p.ingots.gold! * price("gold"), 3);
  });
  it("uses gears in stock before making new ones for circuits", () => {
    const s = factory();
    s.craft.level = 2;
    s.craft.make = ["circuit"];
    s.craft.stock = { gear: 1000 };
    const p = planCraft(s, CONTENT, computeRates(s, CONTENT), 10);
    expect(p.delta.circuit).toBeCloseTo(10, 9);
    expect(p.delta.gear).toBeCloseTo(-20, 9);
    expect(p.ingots.iron ?? 0).toBe(0);
  });
  it("uses at most ingotShare of the ingots of each layer", () => {
    const s = factory();
    s.craft.level = BALANCE.craft.maxLevel; // 5回/秒 > 鉄 20個/秒 × 0.5 ÷ 10個
    s.craft.make = ["gear"];
    const p = planCraft(s, CONTENT, computeRates(s, CONTENT), 10);
    expect(p.ingots.iron).toBeCloseTo(20 * 10 * BALANCE.craft.ingotShare, 6);
    expect(p.delta.gear).toBeCloseTo(10, 6);
  });
  it("cannot make a part whose layer makes no ingots", () => {
    const s = factory();
    s.craft.level = 2;
    s.craft.make = ["core"]; // マグマの延べ棒がない
    const p = planCraft(s, CONTENT, computeRates(s, CONTENT), 10);
    expect(p.crafts).toBe(0);
    expect(p.cost).toBe(0);
  });
});

describe("crafting while playing and while away", () => {
  it("a tick earns the line's money minus the ingots spent on parts", () => {
    const a = factory();
    const b = factory();
    b.craft.level = 2;
    b.craft.make = ["gear"];
    tick(a, CONTENT, 100, seededRng(1));
    tick(b, CONTENT, 100, seededRng(1));
    // 1回/秒 × 0.1秒：歯車 0.1 個 = 鉄の延べ棒 1 個
    expect(b.craft.stock.gear).toBeCloseTo(0.1, 9);
    const iron = CONTENT.layers.find((l) => l.id === "iron")!.ingotValue;
    expect(a.money - b.money).toBeCloseTo(iron, 6);
    expect(a.earnedThisRun - b.earnedThisRun).toBeCloseTo(iron, 6);
  });
  it("keeps making parts while away", () => {
    const s = factory();
    s.craft.level = 1;
    s.craft.make = ["gear"];
    applyOffline(s, CONTENT, 3_600_000);
    // 0.5回/秒 × 3600秒（鉄は足りている）
    expect(s.craft.stock.gear).toBeCloseTo(1800, 3);
  });
});

describe("part upgrades", () => {
  it("cost money and parts, and their effects count like bought upgrades", () => {
    const s = factory();
    s.craft.level = 1;
    s.money = 2e6;
    s.craft.stock = { gear: 99 };
    expect(buyPartUpgrade(s, CONTENT, "gear-gearbox")).toBe(false);
    s.craft.stock.gear = 100.5;
    const gain = partUpgradeGain(s, CONTENT, "gear-gearbox");
    expect(buyPartUpgrade(s, CONTENT, "gear-gearbox")).toBe(true);
    expect(s.money).toBe(0);
    expect(s.craft.stock.gear).toBeCloseTo(0.5, 9);
    expect(s.craft.upgrades).toEqual(["gear-gearbox"]);
    expect(buyPartUpgrade(s, CONTENT, "gear-gearbox")).toBe(false);
    expect(purchasedEffects(s, CONTENT)).toContainEqual({
      target: { kind: "stage", stage: "transport" },
      mul: 1.5,
    });
    expect(gain.money).toBeGreaterThanOrEqual(0);
  });
  it("are locked until their depth", () => {
    const s = factory();
    s.depth = 299;
    s.money = 1e15;
    s.craft.stock = { gear: 1e6, circuit: 1e6 };
    expect(buyPartUpgrade(s, CONTENT, "circuit-furnace")).toBe(false);
    s.depth = 300;
    expect(buyPartUpgrade(s, CONTENT, "circuit-furnace")).toBe(true);
  });
  it("a global part upgrade raises the money per second (and the rates memo sees it)", () => {
    const g = new Game({ content: CONTENT, state: factory(), rng: seededRng(3) });
    const before = g.rates().moneyPerSec;
    g.state.depth = 800;
    g.state.money = 1e13;
    g.state.craft.level = 1;
    g.state.craft.stock = { core: 150 };
    expect(g.buyPartUpgrade("core-reactor")).toBe(true);
    expect(g.rates().moneyPerSec).toBeCloseTo(before * 1.25, 6);
  });
});

describe("relocation", () => {
  it("clears the workshop, the parts and the part upgrades", () => {
    const s = factory();
    s.earnedThisRun = s.earnedAllTime = 1e15;
    s.craft = { level: 3, make: ["gear"], stock: { gear: 5 }, upgrades: ["gear-gearbox"] };
    expect(relocate(s)).toBeGreaterThan(0);
    expect(s.craft).toEqual({ level: 0, make: [], stock: {}, upgrades: [] });
  });
});
