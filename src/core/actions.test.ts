import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import type { MachineDef } from "../content";
import {
  buyBlueprintUpgrade,
  canPlace,
  buyCatUpgrade,
  buyMachine,
  buyUpgrade,
  click,
  levelMachine,
  machineCost,
  machineLevelCost,
  machinePrice,
  ownedCount,
} from "./actions";
import { computeRates } from "./rates";
import { newGame } from "./state";

describe("actions", () => {
  it("machine cost grows by costGrowth", () =>
    expect(machineCost({ baseCost: 10, costGrowth: 1.15 } as MachineDef, 2)).toBe(13));

  it("machine cost applies a cost multiplier", () =>
    expect(machineCost({ baseCost: 10, costGrowth: 1.15 } as MachineDef, 2, 8)).toBe(105));

  it("machine price scales by the layer it is placed in and counts only that layer", () => {
    const s = newGame(0);
    s.depth = 60;
    const drill = CONTENT.machines.find((m) => m.id === "drill")!;
    const bedrock = CONTENT.layers.find((l) => l.id === "bedrock")!;
    expect(bedrock.costMul).toBeGreaterThan(1);
    expect(machinePrice(s, CONTENT, drill, "topsoil")).toBe(machineCost(drill, 0, 1));
    expect(machinePrice(s, CONTENT, drill, "bedrock")).toBe(machineCost(drill, 0, bedrock.costMul));
    s.money = 1e12;
    for (let i = 0; i < 3; i++) expect(buyMachine(s, CONTENT, "drill", "topsoil")).toBe(true);
    // 表土の台数は岩盤の値段に効かない
    expect(machinePrice(s, CONTENT, drill, "bedrock")).toBe(machineCost(drill, 0, bedrock.costMul));
    expect(machinePrice(s, CONTENT, drill, "topsoil")).toBe(machineCost(drill, 3, 1));
    const before = s.money;
    expect(buyMachine(s, CONTENT, "drill", "bedrock")).toBe(true);
    expect(before - s.money).toBe(machineCost(drill, 0, bedrock.costMul));
    expect(ownedCount(s, "drill")).toBe(4);
    expect(ownedCount(s, "drill", "bedrock")).toBe(1);
  });

  it("surface and frontier machines use their total count and no layer multiplier", () => {
    const s = newGame(0);
    const depot = CONTENT.machines.find((m) => m.id === "ship-depot")!;
    s.money = 1e6;
    expect(buyMachine(s, CONTENT, "ship-depot", "surface")).toBe(true);
    expect(machinePrice(s, CONTENT, depot, "surface")).toBe(machineCost(depot, 1));
  });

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

  it("a machine bound to a layer is placed only there (others go anywhere)", () => {
    const s = newGame(0);
    s.depth = 900; // 地底湖・マグマ層まで開いている
    s.money = 1e30;
    const snap = JSON.stringify(s);
    expect(buyMachine(s, CONTENT, "gen-geo", "topsoil")).toBe(false);
    expect(buyMachine(s, CONTENT, "gen-geo", "lake")).toBe(false);
    expect(buyMachine(s, CONTENT, "gen-hydro", "magma")).toBe(false);
    expect(JSON.stringify(s)).toBe(snap);
    expect(
      canPlace(
        CONTENT.machines.find((m) => m.id === "gen-geo")!,
        "topsoil",
      ),
    ).toBe(false);
    expect(
      canPlace(
        CONTENT.machines.find((m) => m.id === "gen-geo")!,
        "magma",
      ),
    ).toBe(true);
    expect(
      canPlace(
        CONTENT.machines.find((m) => m.id === "gen-coal")!,
        "topsoil",
      ),
    ).toBe(true);
    expect(buyMachine(s, CONTENT, "gen-geo", "magma")).toBe(true);
    expect(buyMachine(s, CONTENT, "gen-hydro", "lake")).toBe(true);
    expect(buyMachine(s, CONTENT, "gen-coal", "topsoil")).toBe(true);
    expect(buyMachine(s, CONTENT, "gen-coal", "magma")).toBe(true);
    expect(s.machines.map((m) => `${m.type}@${m.layer}`)).toEqual([
      "gen-geo@magma",
      "gen-hydro@lake",
      "gen-coal@topsoil",
      "gen-coal@magma",
    ]);
  });

  it("bound machines already placed elsewhere (old saves) stay and keep counting", () => {
    const s = newGame(0);
    s.depth = 900;
    s.money = 1e30;
    s.machines.push({ id: 1, type: "gen-hydro", layer: "topsoil", slot: 0 });
    s.nextMachineId = 2;
    expect(buyMachine(s, CONTENT, "gen-hydro", "topsoil")).toBe(false);
    expect(s.machines).toHaveLength(1);
    expect(ownedCount(s, "gen-hydro", "topsoil")).toBe(1);
    expect(computeRates(s, CONTENT).powerGen).toBeGreaterThan(0);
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

describe("kitten upgrades unlock by achievement count", () => {
  it("kitten-2 is not buyable at 9 achievements, buyable at 10 (with money)", () => {
    const s = newGame(0);
    s.money = 1e7;
    s.achievements = CONTENT.achievements.slice(0, 9).map((a) => a.id);
    expect(buyUpgrade(s, CONTENT, "kitten-2")).toBe(false);
    expect(s.money).toBe(1e7);
    s.achievements = CONTENT.achievements.slice(0, 10).map((a) => a.id);
    expect(buyUpgrade(s, CONTENT, "kitten-2")).toBe(true);
    expect(s.upgrades).toContain("kitten-2");
    expect(s.money).toBe(1e7 - 5_000_000);
  });
});
