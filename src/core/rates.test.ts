import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { newGame } from "./state";
import type { GameState } from "./types";
import { computeRates, currentLayer } from "./rates";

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
