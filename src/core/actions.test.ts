import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import type { MachineDef } from "../content";
import {
  buyBlueprintUpgrade,
  buyCatUpgrade,
  buyMachine,
  buyUpgrade,
  click,
  levelMachine,
  machineCost,
  machineLevelCost,
} from "./actions";
import { newGame } from "./state";

describe("actions", () => {
  it("machine cost grows by costGrowth", () =>
    expect(machineCost({ baseCost: 10, costGrowth: 1.15 } as MachineDef, 2)).toBe(13));

  it("buyMachine spends money, assigns id/slot and layer", () => {
    const s = newGame(0);
    s.money = 1000;
    expect(buyMachine(s, CONTENT, "drill", "topsoil")).toBe(true);
    expect(buyMachine(s, CONTENT, "drill", "topsoil")).toBe(true);
    expect(s.machines.map((m) => [m.id, m.slot, m.layer])).toEqual([
      [1, 0, "topsoil"],
      [2, 1, "topsoil"],
    ]);
    expect(s.money).toBe(
      1000 -
        machineCost(
          CONTENT.machines.find((m) => m.id === "drill")!,
          0,
        ) -
        machineCost(
          CONTENT.machines.find((m) => m.id === "drill")!,
          1,
        ),
    );
  });

  it("buyMachine refuses when broke, locked, or layer not unlocked", () => {
    const s = newGame(0);
    const snap = JSON.stringify(s);
    expect(buyMachine(s, CONTENT, "drill", "topsoil")).toBe(false); // broke
    s.money = 1e9;
    const snap2 = JSON.stringify(s);
    expect(buyMachine(s, CONTENT, "smelter", "topsoil")).toBe(false); // locked
    expect(buyMachine(s, CONTENT, "drill", "bedrock")).toBe(false); // layer not unlocked
    expect(buyMachine(s, CONTENT, "drill", "surface")).toBe(false);
    expect(buyMachine(s, CONTENT, "nope", "topsoil")).toBe(false);
    expect(JSON.stringify(s)).toBe(snap2);
    expect(snap).not.toBe(snap2);
  });

  it("buyUpgrade checks owned/locked/money", () => {
    const s = newGame(0);
    s.money = 1000;
    expect(buyUpgrade(s, CONTENT, "drill-1")).toBe(false); // locked
    s.machines.push({ id: 1, type: "drill", layer: "topsoil", slot: 0 });
    expect(buyUpgrade(s, CONTENT, "nope")).toBe(false);
    expect(buyUpgrade(s, CONTENT, "drill-1")).toBe(true);
    expect(s.money).toBe(900);
    expect(buyUpgrade(s, CONTENT, "drill-1")).toBe(false); // owned
    s.money = 0;
    s.upgrades = [];
    expect(buyUpgrade(s, CONTENT, "drill-1")).toBe(false); // broke
    expect(s.upgrades).toEqual([]);
  });

  it("levelMachine costs level+1 cat points", () => {
    const s = newGame(0);
    s.cat.points = 3;
    expect(levelMachine(s, "drill")).toBe(false); // not owned
    s.machines.push({ id: 1, type: "drill", layer: "topsoil", slot: 0 });
    expect(machineLevelCost(0)).toBe(1);
    expect(levelMachine(s, "drill")).toBe(true);
    expect(s.cat.points).toBe(2);
    expect(levelMachine(s, "drill")).toBe(true);
    expect(s.cat.points).toBe(0);
    expect(s.machineLevels.drill).toBe(2);
    expect(levelMachine(s, "drill")).toBe(false);
    expect(s.machineLevels.drill).toBe(2);
  });

  it("buyCatUpgrade and buyBlueprintUpgrade use their own currencies", () => {
    const s = newGame(0);
    expect(buyCatUpgrade(s, CONTENT, "cat-bonus-1")).toBe(false);
    s.cat.points = 3;
    expect(buyCatUpgrade(s, CONTENT, "cat-bonus-1")).toBe(true);
    expect(s.cat.points).toBe(0);
    expect(buyCatUpgrade(s, CONTENT, "cat-bonus-1")).toBe(false);
    expect(buyBlueprintUpgrade(s, CONTENT, "bp-global")).toBe(false);
    s.blueprints.unspent = 1;
    expect(buyBlueprintUpgrade(s, CONTENT, "bp-global")).toBe(true);
    expect(s.blueprints.unspent).toBe(0);
    expect(buyBlueprintUpgrade(s, CONTENT, "bp-global")).toBe(false);
    expect(buyBlueprintUpgrade(s, CONTENT, "zzz")).toBe(false);
  });

  it("click adds money, earned totals, clicks and depth", () => {
    const s = newGame(0);
    const r = click(s, CONTENT);
    expect(s.stats.clicks).toBe(1);
    expect(s.money).toBe(r.money);
    expect(s.earnedThisRun).toBe(r.money);
    expect(s.earnedAllTime).toBe(r.money);
    expect(r.meters).toBeGreaterThan(0);
    expect(s.depth).toBeCloseTo(r.meters);
  });

  it("1000 rapid clicks stay finite and add exactly 1000 clicks", () => {
    const s = newGame(0);
    for (let i = 0; i < 1000; i++) click(s, CONTENT);
    expect(s.stats.clicks).toBe(1000);
    expect(Number.isFinite(s.money)).toBe(true);
    expect(Number.isFinite(s.depth)).toBe(true);
  });
});
