import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { buyMachines, buyUpgrade } from "./actions";
import { currentLayer } from "./dig";
import { machineGain, upgradeGain } from "./purchase-gain";
import { computeRates, ratesFor } from "./rates";
import { newGame } from "./state";
import type { GameState } from "./types";

function game(depth = 0): GameState {
  const s = newGame(0);
  s.cat.mood = 0;
  s.depth = depth;
  s.money = 1e30;
  return s;
}
function add(s: GameState, type: string, layer: string, n: number) {
  for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
}
const def = (id: string) => CONTENT.machines.find((m) => m.id === id)!;

/** 本当に買ってから計算し直したときの増え方。 */
function realGain(s: GameState, type: string, layer: string, n: number) {
  const before = computeRates(s, CONTENT);
  const after = structuredClone(s);
  expect(buyMachines(after, CONTENT, type, layer, n)).toBe(n);
  const r = computeRates(after, CONTENT);
  return {
    money: r.moneyPerSec - before.moneyPerSec,
    meters: r.digMetersPerSec - before.digMetersPerSec,
    power: r.powerGen - before.powerGen,
  };
}

describe("machineGain (what one more purchase adds)", () => {
  it("is the same as really buying and recomputing when the stage is the bottleneck", () => {
    const s = game();
    add(s, "drill", "topsoil", 1); // 1 個/秒
    add(s, "belt", "topsoil", 1); // 3
    add(s, "ship-depot", "surface", 1); // 6
    const g = machineGain(s, CONTENT, def("drill"), "topsoil", 1);
    expect(g.money).toBeGreaterThan(0);
    expect(g.money).toBeCloseTo(realGain(s, "drill", "topsoil", 1).money, 12);
    expect(g.money).toBeCloseTo(CONTENT.layers[0]!.oreValue, 12);
    expect(g.reason).toBeNull();
  });

  it("is about 0 with the bottleneck stage as the reason when another stage limits", () => {
    const s = game();
    add(s, "drill", "topsoil", 4); // 4
    add(s, "belt", "topsoil", 1); // 3：運搬が詰まっている
    add(s, "ship-depot", "surface", 5);
    const g = machineGain(s, CONTENT, def("drill"), "topsoil", 1);
    expect(g.money).toBeCloseTo(0, 12);
    expect(g.reason).toEqual({ kind: "bottleneck", stage: "transport" });
    // 運搬を買えば増える
    expect(machineGain(s, CONTENT, def("belt"), "topsoil", 1).money).toBeGreaterThan(0);
  });

  it("says mining limits when a belt is bought for a line without enough drills", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 1);
    add(s, "ship-depot", "surface", 1);
    const g = machineGain(s, CONTENT, def("belt"), "topsoil", 1);
    expect(g.money).toBeCloseTo(0, 12);
    expect(g.reason).toEqual({ kind: "bottleneck", stage: "mine" });
  });

  it("says shipping is at its limit when the depot caps every line", () => {
    const s = game();
    add(s, "drill", "topsoil", 10);
    add(s, "belt", "topsoil", 5); // 15
    add(s, "ship-depot", "surface", 1); // 6 < 10
    expect(machineGain(s, CONTENT, def("drill"), "topsoil", 1).reason).toEqual({ kind: "ship" });
    expect(machineGain(s, CONTENT, def("belt"), "topsoil", 1).reason).toEqual({ kind: "ship" });
    // 出荷を足せば増える
    const ship = machineGain(s, CONTENT, def("ship-depot"), "surface", 1);
    expect(ship.money).toBeCloseTo(realGain(s, "ship-depot", "surface", 1).money, 12);
    expect(ship.money).toBeGreaterThan(0);
  });

  it("says shipping has room when a depot would add nothing", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 1);
    add(s, "ship-depot", "surface", 1);
    const g = machineGain(s, CONTENT, def("ship-depot"), "surface", 1);
    expect(g.money).toBeCloseTo(0, 12);
    expect(g.reason).toEqual({ kind: "shipSpare" });
  });

  it("says power is short when a powered machine is bought without enough power", () => {
    const s = game(60); // 精錬機は 50m から
    add(s, "drill", "topsoil", 30);
    add(s, "belt", "topsoil", 10); // 30
    add(s, "smelter", "topsoil", 10); // 40 at full power, uses 20
    add(s, "gen-coal", "topsoil", 1); // 10 → 効率 0.5
    add(s, "ship-depot", "surface", 10);
    expect(computeRates(s, CONTENT).powerEfficiency).toBeCloseTo(0.5);
    const g = machineGain(s, CONTENT, def("smelter"), "topsoil", 1);
    expect(g.money).toBeCloseTo(realGain(s, "smelter", "topsoil", 1).money, 9);
    expect(g.money).toBeLessThanOrEqual(1e-9);
    expect(g.reason).toEqual({ kind: "power" });
    // 発電機は電力と、その電力で増えるお金を見せる
    const gen = machineGain(s, CONTENT, def("gen-coal"), "topsoil", 1);
    expect(gen.power).toBeCloseTo(def("gen-coal").output, 12);
    expect(gen.money).toBeGreaterThan(0);
    expect(gen.money).toBeCloseTo(realGain(s, "gen-coal", "topsoil", 1).money, 9);
    expect(gen.reason).toBeNull();
  });

  it("says power will run short when this purchase is what makes it short", () => {
    const s = game(60);
    add(s, "drill", "topsoil", 30);
    add(s, "belt", "topsoil", 10); // 30
    add(s, "smelter", "topsoil", 10); // 40、使う 20
    add(s, "gen-coal", "topsoil", 2); // 20 ちょうど：いまは足りている
    add(s, "ship-depot", "surface", 10);
    expect(computeRates(s, CONTENT).powerEfficiency).toBe(1);
    const g = machineGain(s, CONTENT, def("smelter"), "topsoil", 1);
    expect(g.money).toBeLessThanOrEqual(0);
    expect(g.reason).toEqual({ kind: "powerRunsOut" });
  });

  it("says smelting has room when every ore is already smelted", () => {
    const s = game();
    add(s, "drill", "topsoil", 2);
    add(s, "belt", "topsoil", 1);
    add(s, "smelter", "topsoil", 1); // 4 ≥ 2
    add(s, "gen-coal", "topsoil", 1);
    add(s, "ship-depot", "surface", 1);
    const g = machineGain(s, CONTENT, def("smelter"), "topsoil", 1);
    expect(g.money).toBeCloseTo(0, 12);
    expect(g.reason).toEqual({ kind: "smeltSpare" });
  });

  it("gives a digger the meters per second it adds and no money", () => {
    const s = game(60); // 岩盤
    add(s, "digger", "frontier", 3);
    const g = machineGain(s, CONTENT, def("digger"), "frontier", 1);
    expect(g.money).toBe(0);
    expect(g.reason).toEqual({ kind: "dig" });
    expect(g.meters).toBeCloseTo(def("digger").output / currentLayer(60, CONTENT).hardness, 12);
    expect(g.meters).toBeCloseTo(realGain(s, "digger", "frontier", 1).meters, 12);
  });

  it("adds up ×10 the same as buying ten", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 3); // 9
    add(s, "ship-depot", "surface", 1); // 6
    const g = machineGain(s, CONTENT, def("drill"), "topsoil", 10);
    // 10台で運搬・出荷を超えるので、増えるのは出荷の 6 まで
    expect(g.money).toBeCloseTo(realGain(s, "drill", "topsoil", 10).money, 12);
    expect(g.money).toBeCloseTo(5, 12);
    expect(g.money).toBeLessThan(10 * machineGain(s, CONTENT, def("drill"), "topsoil", 1).money);
  });

  it("matches a real purchase in a big factory in another layer", () => {
    const s = game(400);
    for (const l of ["topsoil", "bedrock", "iron"]) {
      add(s, "drill", l, 20);
      add(s, "belt", l, 8);
      add(s, "smelter", l, 3);
      add(s, "gen-coal", l, 2);
    }
    add(s, "ship-depot", "surface", 40);
    for (const [type, layer] of [
      ["drill", "bedrock"],
      ["belt", "iron"],
      ["smelter", "iron"],
      ["gen-coal", "topsoil"],
      ["ship-depot", "surface"],
    ] as const) {
      expect(machineGain(s, CONTENT, def(type), layer, 1).money, `${type}@${layer}`).toBeCloseTo(
        realGain(s, type, layer, 1).money,
        9,
      );
    }
  });

  it("is computed once per state change and per amount, then reused", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 1);
    add(s, "ship-depot", "surface", 1);
    const a = machineGain(s, CONTENT, def("drill"), "topsoil", 1);
    s.money += 5;
    s.now += 100;
    expect(machineGain(s, CONTENT, def("drill"), "topsoil", 1)).toBe(a);
    expect(machineGain(s, CONTENT, def("drill"), "topsoil", 10)).not.toBe(a);
    // 状態が変わったら作り直す
    const rates = ratesFor(s, CONTENT);
    add(s, "belt", "topsoil", 1);
    expect(ratesFor(s, CONTENT)).not.toBe(rates);
    const b = machineGain(s, CONTENT, def("drill"), "topsoil", 1);
    expect(b).not.toBe(a);
    expect(b.money).toBeCloseTo(realGain(s, "drill", "topsoil", 1).money, 12);
  });

  it("does not change the state", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 1);
    const before = structuredClone(s);
    machineGain(s, CONTENT, def("drill"), "topsoil", 10);
    upgradeGain(s, CONTENT, "drill-1");
    expect(s).toEqual(before);
  });
});

describe("upgradeGain (what a one-off upgrade adds)", () => {
  it("is the same as really buying the upgrade and recomputing", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 2);
    add(s, "ship-depot", "surface", 1);
    const before = computeRates(s, CONTENT).moneyPerSec;
    const g = upgradeGain(s, CONTENT, "drill-1");
    const t = structuredClone(s);
    expect(buyUpgrade(t, CONTENT, "drill-1")).toBe(true);
    expect(g.money).toBeCloseTo(computeRates(t, CONTENT).moneyPerSec - before, 12);
    expect(g.money).toBeGreaterThan(0);
    expect(g.reason).toBeNull();
  });

  it("shows the real gain of a kitten upgrade (global, grows with the milk)", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 2);
    add(s, "ship-depot", "surface", 1);
    s.achievements = CONTENT.achievements.slice(0, 25).map((a) => a.id);
    const before = computeRates(s, CONTENT).moneyPerSec;
    const g = upgradeGain(s, CONTENT, "kitten-1");
    const t = structuredClone(s);
    expect(buyUpgrade(t, CONTENT, "kitten-1")).toBe(true);
    expect(g.money).toBeCloseTo(computeRates(t, CONTENT).moneyPerSec - before, 12);
    // ミルク 100% × 0.10 = +10%
    expect(g.money).toBeCloseTo(before * 0.1, 12);
    expect(g.reason).toBeNull();
  });

  it("is about 0 with a reason when the upgraded stage is not the bottleneck", () => {
    const s = game();
    add(s, "drill", "topsoil", 5);
    add(s, "belt", "topsoil", 1);
    add(s, "ship-depot", "surface", 5);
    const g = upgradeGain(s, CONTENT, "drill-1");
    expect(g.money).toBeCloseTo(0, 12);
    expect(g.reason).toEqual({ kind: "bottleneck", stage: "transport" });
  });

  it("says power has room for a power upgrade that changes nothing", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 1);
    add(s, "gen-coal", "topsoil", 1);
    const id = CONTENT.upgrades.find((u) =>
      u.effects.some((e) => e.target.kind === "powerUse"),
    )!.id;
    const g = upgradeGain(s, CONTENT, id);
    expect(g.money).toBeCloseTo(0, 12);
    expect(g.reason).toEqual({ kind: "powerSpare" });
  });

  it("says the target is not placed yet when no such machine is anywhere", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 1);
    // 出荷所が無い：出荷所の強化も、出荷の工程の強化も、まだ置いていない
    expect(upgradeGain(s, CONTENT, "depot-1").reason).toEqual({ kind: "notPlaced" });
    expect(upgradeGain(s, CONTENT, "stage-ship").reason).toEqual({ kind: "notPlaced" });
  });

  it("uses the reason of the layer that earns most when layers differ", () => {
    const s = game(60);
    add(s, "drill", "topsoil", 2); // 表土は運搬が無い（稼いでいない）
    add(s, "drill", "bedrock", 10);
    add(s, "belt", "bedrock", 5); // 15
    add(s, "ship-depot", "surface", 1); // 6：稼いでいる岩盤は出荷が上限
    const g = upgradeGain(s, CONTENT, "drill-1");
    expect(g.money).toBe(0);
    expect(g.reason).toEqual({ kind: "ship" });
  });

  it("names the layer when the target's layers have different bottlenecks", () => {
    const s = game(60);
    add(s, "belt", "topsoil", 1); // 表土：採掘が無い
    add(s, "smelter", "topsoil", 1);
    add(s, "drill", "bedrock", 2); // 岩盤：運搬が無い
    add(s, "smelter", "bedrock", 1);
    add(s, "gen-coal", "topsoil", 1);
    const g = upgradeGain(s, CONTENT, "smelter-1");
    expect(g.money).toBe(0);
    expect(g.reason).toEqual({ kind: "bottleneck", stage: "mine", layer: "topsoil" });
    // 層が1つなら名前は付けない
    s.machines = s.machines.filter((m) => m.layer !== "bedrock");
    expect(upgradeGain(s, CONTENT, "smelter-1").reason).toEqual({
      kind: "bottleneck",
      stage: "mine",
    });
  });

  it("gives digger upgrades in meters per second", () => {
    const s = game();
    add(s, "digger", "frontier", 4);
    const id = CONTENT.upgrades.find((u) =>
      u.effects.some((e) => e.target.kind === "machine" && e.target.id === "digger"),
    )!.id;
    const g = upgradeGain(s, CONTENT, id);
    expect(g.meters).toBeGreaterThan(0);
    expect(g.reason).toEqual({ kind: "dig" });
  });

  it("gives click upgrades in money per click and has no reason", () => {
    const s = game();
    const id = CONTENT.upgrades.find((u) => u.effects.some((e) => e.target.kind === "click"))!.id;
    const g = upgradeGain(s, CONTENT, id);
    expect(g.click).toBeGreaterThan(0);
    expect(g.reason).toBeNull();
  });

  it("has no gain and no reason for upgrades that do not touch the rates", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    add(s, "belt", "topsoil", 1);
    const id = CONTENT.upgrades.find((u) =>
      u.effects.some((e) => e.target.kind === "offlineCap"),
    )!.id;
    expect(upgradeGain(s, CONTENT, id)).toEqual({
      money: 0,
      meters: 0,
      power: 0,
      click: 0,
      reason: null,
    });
  });
});

describe("bottleneck reasons do not pass the blame around (play-test)", () => {
  // 採掘 3 個/秒（ドリル3台）と運搬 3 個/秒（ベルト1台）がちょうど同じ。どちらか片方だけ買っても
  // 増えない。以前は、ドリルの行が「運搬がボトルネック」、ベルトの行が「採掘がボトルネック」、
  // 上の見出しが「採掘がボトルネック」と、互いに相手を指していた
  function tied() {
    const s = game();
    add(s, "drill", "topsoil", 3);
    add(s, "belt", "topsoil", 1);
    add(s, "ship-depot", "surface", 5);
    return s;
  }
  it("the line knows that mining and transport limit together", () => {
    const line = computeRates(tied(), CONTENT).lines.find((l) => l.layer === "topsoil")!;
    expect(line.bottleneck).toBe("mine");
    expect(line.alsoLimits).toBe("transport");
  });
  it("each row asks for the other stage together, not that the other is the bottleneck", () => {
    const s = tied();
    const drill = machineGain(s, CONTENT, def("drill"), "topsoil", 1);
    const belt = machineGain(s, CONTENT, def("belt"), "topsoil", 1);
    expect(drill.money).toBeCloseTo(0, 12);
    expect(belt.money).toBeCloseTo(0, 12);
    expect(drill.reason).toEqual({ kind: "together", stage: "transport" });
    expect(belt.reason).toEqual({ kind: "together", stage: "mine" });
  });
  it("a clear bottleneck still names the one stage", () => {
    const s = game();
    add(s, "drill", "topsoil", 4);
    add(s, "belt", "topsoil", 1);
    add(s, "ship-depot", "surface", 5);
    const line = computeRates(s, CONTENT).lines.find((l) => l.layer === "topsoil")!;
    expect(line.bottleneck).toBe("transport");
    expect(line.alsoLimits).toBeUndefined();
    expect(machineGain(s, CONTENT, def("drill"), "topsoil", 1).reason).toEqual({
      kind: "bottleneck",
      stage: "transport",
    });
  });
});
