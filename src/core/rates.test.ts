import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { currentLayer } from "./dig";
import { computeRates, stageFlows } from "./rates";
import { newGame } from "./state";
import type { GameState } from "./types";

function game(depth = 0): GameState {
  const s = newGame(0);
  s.cat.mood = 0;
  s.depth = depth;
  return s;
}
function add(s: GameState, type: string, layer: string, n: number) {
  for (let i = 0; i < n; i++) {
    s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
  }
}

describe("computeRates", () => {
  it("no machines gives zero income and no NaN", () => {
    const r = computeRates(game(), CONTENT);
    expect(r.moneyPerSec).toBe(0);
    expect(r.digMetersPerSec).toBe(0);
    expect(r.powerEfficiency).toBe(1);
    expect(Number.isNaN(r.clickMoney)).toBe(false);
    expect(r.clickPower).toBe(BALANCE.clickPowerBase);
  });
  it("computes money from a simple line", () => {
    const s = game();
    add(s, "drill", "topsoil", 2); // 2 ore/s
    add(s, "belt", "topsoil", 1); // 3
    add(s, "smelter", "topsoil", 1); // 4, powered
    add(s, "ship-depot", "surface", 1); // 6
    const r = computeRates(s, CONTENT);
    // smelter unpowered, no gen: efficiency 0 -> no smelting; powerUse 2 > gen 0
    expect(r.powerEfficiency).toBe(0);
    expect(r.moneyPerSec).toBeCloseTo(2 * 1);
    add(s, "gen-coal", "topsoil", 1); // 10 power
    const r2 = computeRates(s, CONTENT);
    expect(r2.powerEfficiency).toBe(1);
    // ore 2 -> all smelted (cap 4): ingot 2 * 3
    expect(r2.moneyPerSec).toBeCloseTo(6);
    expect(r2.lines[0]!.ingot).toBeCloseTo(2);
  });
  it("power shortage scales powered machines only", () => {
    const s = game();
    add(s, "drill", "topsoil", 10); // unpowered, 10 ore/s
    add(s, "belt", "topsoil", 10); // 30
    add(s, "smelter", "topsoil", 50); // cap 200, use 100
    add(s, "gen-coal", "topsoil", 5); // gen 50
    add(s, "ship-depot", "surface", 10); // 60
    const r = computeRates(s, CONTENT);
    expect(r.powerGen).toBe(50);
    expect(r.powerUse).toBe(100);
    expect(r.powerEfficiency).toBeCloseTo(0.5);
    expect(r.lines[0]!.ore + r.lines[0]!.ingot).toBeCloseTo(10); // drill unchanged
    expect(r.lines[0]!.smeltShort).toBe(false); // 100 cap >= 10
  });
  it("powered smelter capacity halves under shortage", () => {
    const build = (gens: number) => {
      const s = game();
      add(s, "drill", "topsoil", 30); // 30 ore/s, unpowered
      add(s, "belt", "topsoil", 10); // 30
      add(s, "smelter", "topsoil", 10); // cap 40 at full power, use 20
      add(s, "gen-coal", "topsoil", gens);
      add(s, "ship-depot", "surface", 10);
      return computeRates(s, CONTENT);
    };
    const full = build(3); // gen 30 >= use 20
    expect(full.powerEfficiency).toBe(1);
    expect(full.lines[0]!.ingot).toBeCloseTo(30);
    expect(full.lines[0]!.smeltShort).toBe(false);
    const half = build(1); // gen 10 / use 20 -> 0.5, cap 20 < flow 30
    expect(half.powerEfficiency).toBeCloseTo(0.5);
    expect(half.lines[0]!.ingot).toBeCloseTo(20);
    expect(half.lines[0]!.ore).toBeCloseTo(10);
    expect(half.lines[0]!.smeltShort).toBe(true);
  });
  it("reports transport as bottleneck when it limits the line", () => {
    const s = game();
    add(s, "drill", "topsoil", 10);
    add(s, "belt", "topsoil", 1); // 3
    add(s, "ship-depot", "surface", 10);
    expect(computeRates(s, CONTENT).lines[0]!.bottleneck).toBe("transport");
    const s2 = game();
    add(s2, "drill", "topsoil", 1);
    add(s2, "belt", "topsoil", 1);
    add(s2, "ship-depot", "surface", 10);
    expect(computeRates(s2, CONTENT).lines[0]!.bottleneck).toBe("mine");
  });
  it("reports ship as bottleneck when saturated", () => {
    const s = game();
    add(s, "drill", "topsoil", 5);
    add(s, "belt", "topsoil", 5);
    add(s, "drill", "topsoil", 5); // 10 ore/s, belt 15
    add(s, "ship-depot", "surface", 1); // 6 < 10
    expect(computeRates(s, CONTENT).lines[0]!.bottleneck).toBe("ship");
  });
  it("dig meters per sec divides by current layer hardness", () => {
    const s = game(60); // 岩盤
    add(s, "digger", "frontier", 8);
    const out = 8 * CONTENT.machines.find((m) => m.id === "digger")!.output;
    const r = computeRates(s, CONTENT);
    expect(currentLayer(60, CONTENT).id).toBe("bedrock");
    expect(r.digPower).toBeCloseTo(out);
    expect(r.digMetersPerSec).toBeCloseTo(out / currentLayer(60, CONTENT).hardness);
  });
  it("click rates use base power, click mult and layer ore value", () => {
    const s = game(60);
    s.fever.active = [{ kind: "drillRush", endsAt: 99 }];
    const r = computeRates(s, CONTENT);
    expect(r.clickPower).toBeCloseTo(20 * BALANCE.clickPowerBase);
    expect(r.clickMoney).toBeCloseTo(20 * BALANCE.clickMoneyBase * CONTENT.layers[1]!.oreValue);
  });
  it("only reached layers get lines", () => {
    const s = game(0);
    add(s, "drill", "bedrock", 3);
    expect(computeRates(s, CONTENT).lines.map((l) => l.layer)).toEqual(["topsoil"]);
  });
});

describe("stageFlows", () => {
  const out = (id: string) => CONTENT.machines.find((m) => m.id === id)!.output;

  it("gives each stage of a layer its capacity and the flow that really passes", () => {
    const s = game();
    add(s, "drill", "topsoil", 4);
    add(s, "belt", "topsoil", 1);
    add(s, "ship-depot", "surface", 5);
    const f = stageFlows(s, CONTENT);
    const top = f.layers.get("topsoil")!;
    const moved = Math.min(4 * out("drill"), out("belt"), 5 * out("ship-depot"));
    expect(top.mine).toEqual({ capacity: 4 * out("drill"), flow: moved });
    expect(top.transport.capacity).toBeCloseTo(out("belt"));
    expect(top.transport.flow).toBeCloseTo(moved);
    expect(top.smelt).toEqual({ capacity: 0, flow: 0 });
    expect(f.ship.capacity).toBeCloseTo(5 * out("ship-depot"));
    expect(f.ship.flow).toBeCloseTo(moved);
    // 既存の Rates と食い違わない
    const r = computeRates(s, CONTENT);
    const line = r.lines.find((l) => l.layer === "topsoil")!;
    expect(top.transport.flow).toBeCloseTo(line.ore + line.ingot);
    expect(top.smelt.flow).toBeCloseTo(line.ingot);
  });
  it("scales every stage of every layer down when shipping is the limit", () => {
    const second = CONTENT.layers[1]!;
    const s = game(second.startDepth + 1);
    add(s, "drill", "topsoil", 10);
    add(s, "belt", "topsoil", 10);
    add(s, "drill", second.id, 10);
    add(s, "belt", second.id, 10);
    add(s, "ship-depot", "surface", 1);
    const f = stageFlows(s, CONTENT);
    const ship = out("ship-depot");
    expect(f.ship.flow).toBeCloseTo(ship);
    let total = 0;
    for (const l of f.layers.values()) {
      expect(l.mine.flow).toBeLessThan(l.mine.capacity);
      total += l.transport.flow;
    }
    expect(total).toBeCloseTo(ship);
    for (const line of computeRates(s, CONTENT).lines) {
      expect(f.layers.get(line.layer)!.transport.flow).toBeCloseTo(line.ore + line.ingot);
    }
  });
  it("counts ingots made as the smelting flow, capped by its capacity", () => {
    const s = game(CONTENT.layers[1]!.startDepth + 1);
    add(s, "drill", "topsoil", 20);
    add(s, "belt", "topsoil", 20);
    add(s, "smelter", "topsoil", 1);
    add(s, "gen-coal", "topsoil", 1);
    add(s, "ship-depot", "surface", 50);
    const top = stageFlows(s, CONTENT).layers.get("topsoil")!;
    expect(top.smelt.capacity).toBeCloseTo(out("smelter"));
    expect(top.smelt.flow).toBeCloseTo(Math.min(out("smelter"), top.transport.flow));
  });
  it("lists only reached layers", () => {
    const f = stageFlows(game(0), CONTENT);
    expect([...f.layers.keys()]).toEqual(["topsoil"]);
    expect(f.ship).toEqual({ capacity: 0, flow: 0 });
  });
});

describe("bottleneck without a depot", () => {
  it("ore flowing toward zero ship capacity names the ship, then mining once a depot is built", () => {
    const s = newGame(0);
    for (let i = 0; i < 3; i++)
      s.machines.push({ id: s.nextMachineId++, type: "drill", layer: "topsoil", slot: i });
    s.machines.push({ id: s.nextMachineId++, type: "belt", layer: "topsoil", slot: 3 });
    const before = computeRates(s, CONTENT).lines.find((l) => l.layer === "topsoil")!;
    expect(before.bottleneck).toBe("ship");
    s.machines.push({ id: s.nextMachineId++, type: "ship-depot", layer: "surface", slot: 0 });
    const after = computeRates(s, CONTENT).lines.find((l) => l.layer === "topsoil")!;
    expect(after.bottleneck).toBe("mine");
  });
  it("a layer with nothing flowing (no transport) does not blame the ship", () => {
    const s = newGame(0);
    s.machines.push({ id: s.nextMachineId++, type: "drill", layer: "topsoil", slot: 0 });
    expect(computeRates(s, CONTENT).lines[0]!.bottleneck).toBe("transport");
  });
});
