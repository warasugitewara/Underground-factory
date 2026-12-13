import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { checkAchievements } from "./achievements";
import { buyBlueprintUpgrade, buyMachine, buyMachines, canPlace, mergeMachines } from "./actions";
import { isUnlocked } from "./dig";
import { buySlot, setModule, setOverclock } from "./layer-settings";
import { computeProcess } from "./process";
import { relocate } from "./prestige";
import { computeRates, ratesFor, type Rates } from "./rates";
import { newGame } from "./state";
import type { GameState } from "./types";

// 鉱石処理（I1・Ruling AV）

const def = (id: string) => CONTENT.machines.find((m) => m.id === id)!;
const caps = (o: Record<string, number>) => new Map(Object.entries(o));

/** 2回目の工場：鉱石処理の研究を持っていて、岩盤まで掘った。電力はたっぷり。 */
function lab(depth = 60): GameState {
  const s = newGame(0);
  s.cat.mood = 0;
  s.depth = depth;
  s.money = 1e30;
  s.fever.nextSpawnAt = 1e15;
  s.stats.relocations = 1;
  s.blueprints.upgrades = ["bp-ore-lab"];
  return s;
}
/** 岩盤のライン：採掘 20/秒（運搬・出荷は余る）。精錬はしない（鉱石のまま売る）。 */
function bedrockLine(s: GameState): GameState {
  expect(buyMachines(s, CONTENT, "drill", "bedrock", 20)).toBe(20);
  expect(buyMachines(s, CONTENT, "belt", "bedrock", 10)).toBe(10);
  expect(buyMachines(s, CONTENT, "ship-depot", "surface", 10)).toBe(10);
  expect(buyMachines(s, CONTENT, "gen-coal", "bedrock", 100)).toBe(100);
  return s;
}
const line = (r: Rates, layer: string) => r.lines.find((l) => l.layer === layer)!;

describe("ore processing: the multiplier math", () => {
  it("no process machines: no process entry, multiplier 1", () => {
    const out = computeProcess([{ layer: "a", input: 10, caps: caps({ drill: 5 }) }], () => 0);
    expect(out.lines.size).toBe(0);
  });
  it("a crusher stage that takes everything doubles the value", () => {
    const out = computeProcess([{ layer: "a", input: 10, caps: caps({ crusher: 12 }) }], () => 0);
    expect(out.lines.get("a")!.mul).toBe(2);
  });
  it("a washer without water does nothing more: the value stays ×2", () => {
    const out = computeProcess(
      [{ layer: "a", input: 10, caps: caps({ crusher: 10, washer: 10 }) }],
      () => 0,
    );
    const l = out.lines.get("a")!;
    expect(l.mul).toBe(2);
    expect(l.stages[1]).toMatchObject({ machine: "washer", demand: 10, flow: 0, supplied: 0 });
  });
  it("partial capacities give the weighted mix", () => {
    // p1 = 8, p2 = 4, p3 = 2, p4 = 0 → (2·1 + 4·2 + 2·3 + 2·4) / 10 = 2.4
    const out = computeProcess(
      [{ layer: "a", input: 10, caps: caps({ crusher: 8, washer: 4, "chem-plant": 2 }) }],
      () => 100,
    );
    const l = out.lines.get("a")!;
    expect(l.stages.map((x) => x.flow)).toEqual([8, 4, 2, 0]);
    expect(l.mul).toBeCloseTo(2.4, 12);
    // 全部の段がそろえば ×5
    const full = computeProcess(
      [
        {
          layer: "a",
          input: 10,
          caps: caps({ crusher: 10, washer: 10, "chem-plant": 10, crystallizer: 10 }),
        },
      ],
      () => 100,
    );
    expect(full.lines.get("a")!.mul).toBe(5);
  });
  it("splits a short material across layers by their demand", () => {
    // 洗浄機が欲しい水：a は min(6, 8) = 6、b は min(3, 3) = 3。水は 4.5 しか無い → 半分ずつ
    const out = computeProcess(
      [
        { layer: "a", input: 6, caps: caps({ crusher: 10, washer: 8 }) },
        { layer: "b", input: 5, caps: caps({ crusher: 3, washer: 10 }) },
      ],
      (p) => (p === "pump" ? 4.5 : 0),
    );
    const a = out.lines.get("a")!.stages[1]!;
    const b = out.lines.get("b")!.stages[1]!;
    expect(a.flow).toBeCloseTo(3, 12);
    expect(b.flow).toBeCloseTo(1.5, 12);
    expect(a.supplied).toBeCloseTo(0.5, 12);
    expect(out.materials.find((m) => m.id === "water")).toEqual({
      id: "water",
      producer: "pump",
      supply: 4.5,
      used: 4.5,
    });
    // 足りていれば、欲しいだけ
    const plenty = computeProcess(
      [
        { layer: "a", input: 6, caps: caps({ crusher: 10, washer: 8 }) },
        { layer: "b", input: 5, caps: caps({ crusher: 3, washer: 10 }) },
      ],
      () => 100,
    );
    expect(plenty.lines.get("a")!.stages[1]!.flow).toBe(6);
    expect(plenty.lines.get("b")!.stages[1]!.flow).toBe(3);
    expect(plenty.materials.find((m) => m.id === "water")!.used).toBe(9);
  });
  it("no ore reaching smelt: multiplier 1", () => {
    const out = computeProcess([{ layer: "a", input: 0, caps: caps({ crusher: 10 }) }], () => 0);
    expect(out.lines.get("a")!.mul).toBe(1);
  });
});

describe("ore processing in the rates", () => {
  it("leaves a factory without process machines unchanged", () => {
    const s = bedrockLine(lab());
    const r = computeRates(s, CONTENT);
    expect(line(r, "bedrock").process).toBeUndefined();
    expect(line(r, "bedrock").moneyPerSec).toBeGreaterThan(0);
  });
  it("crushers that take the whole line double that line's money (items unchanged)", () => {
    const s = bedrockLine(lab());
    const before = line(computeRates(s, CONTENT), "bedrock");
    expect(buyMachines(s, CONTENT, "crusher", "bedrock", 5)).toBe(5); // 20/秒
    const after = line(computeRates(s, CONTENT), "bedrock");
    expect(after.process!.mul).toBeCloseTo(2, 12);
    expect(after.moneyPerSec).toBeCloseTo(before.moneyPerSec * 2, 6);
    expect(after.ore).toBeCloseTo(before.ore, 12);
    expect(after.ingot).toBeCloseTo(before.ingot, 12);
    expect(after.bottleneck).toBe(before.bottleneck);
  });
  it("too few crushers process only part of the line", () => {
    const s = bedrockLine(lab());
    buyMachine(s, CONTENT, "crusher", "bedrock"); // 4 of 20
    expect(line(computeRates(s, CONTENT), "bedrock").process!.mul).toBeCloseTo(1.2, 12);
  });
  it("tiers, overclock, modules and power affect process machines like any layer machine", () => {
    const s = bedrockLine(lab());
    buyMachines(s, CONTENT, "drill", "bedrock", 80); // 100/秒
    buyMachines(s, CONTENT, "belt", "bedrock", 30);
    buyMachines(s, CONTENT, "ship-depot", "surface", 20);
    buyMachines(s, CONTENT, "crusher", "bedrock", 10); // 40/秒
    const cap = () => line(computeRates(s, CONTENT), "bedrock").process!.stages[0]!.capacity;
    expect(cap()).toBeCloseTo(40, 9);
    expect(mergeMachines(s, CONTENT, "crusher", "bedrock", 2, 1)).toBe(1);
    expect(cap()).toBeCloseTo(48, 9); // 改良型：×1.2
    expect(setOverclock(s, CONTENT, "bedrock", true)).toBe(true);
    expect(cap()).toBeCloseTo(60, 9); // オーバークロック：×1.25
    expect(buySlot(s, CONTENT, "bedrock")).toBe(true);
    expect(setModule(s, CONTENT, "bedrock", 0, "speed")).toBe(true);
    expect(cap()).toBeCloseTo(75, 9); // 速度：×1.25
    // 電力が足りないと遅くなる（止まらない）
    s.machines = s.machines.filter((m) => m.type !== "gen-coal");
    buyMachines(s, CONTENT, "gen-coal", "bedrock", 1);
    const r = computeRates(s, CONTENT);
    expect(r.powerEfficiency).toBeLessThan(1);
    expect(line(r, "bedrock").process!.stages[0]!.capacity).toBeCloseTo(75 * r.powerEfficiency, 9);
  });
  it("water from the lake pump feeds washers in other layers", () => {
    const s = bedrockLine(lab(600));
    buyMachines(s, CONTENT, "crusher", "bedrock", 5);
    buyMachines(s, CONTENT, "washer", "bedrock", 7); // 21/秒
    const r0 = computeRates(s, CONTENT);
    expect(line(r0, "bedrock").process!.mul).toBeCloseTo(2, 12);
    expect(line(r0, "bedrock").process!.stages[1]!.supplied).toBe(0);
    expect(buyMachines(s, CONTENT, "pump", "lake", 4)).toBe(4); // 水 12/秒
    const r1 = computeRates(s, CONTENT);
    // 20 のうち 12 を洗う：(8·2 + 12·3) / 20 = 2.6
    expect(line(r1, "bedrock").process!.mul).toBeCloseTo(2.6, 12);
    expect(r1.materials.find((m) => m.id === "water")).toMatchObject({ supply: 12, used: 12 });
  });
  it("the rates memo changes when a process machine is bought", () => {
    const s = bedrockLine(lab());
    const a = ratesFor(s, CONTENT);
    expect(ratesFor(s, CONTENT)).toBe(a);
    buyMachine(s, CONTENT, "crusher", "bedrock");
    const b = ratesFor(s, CONTENT);
    expect(b).not.toBe(a);
    expect(b.moneyPerSec).toBeGreaterThan(a.moneyPerSec);
    expect(b).toStrictEqual(computeRates(structuredClone(s), CONTENT));
  });
});

describe("ore processing: unlock and placement", () => {
  const ids = [
    "crusher",
    "washer",
    "chem-plant",
    "crystallizer",
    "pump",
    "extractor",
    "catalyst-rig",
  ];
  it("no process machine can be bought before bp-ore-lab", () => {
    const s = lab(1300);
    s.blueprints.upgrades = [];
    for (const id of ids) {
      expect(isUnlocked(def(id).unlock, s), id).toBe(false);
      const layer = def(id).homeLayer ?? "bedrock";
      expect(buyMachine(s, CONTENT, id, layer), id).toBe(false);
    }
    s.blueprints.upgrades = ["bp-ore-lab"];
    for (const id of ids) {
      const layer = def(id).homeLayer ?? "bedrock";
      expect(buyMachine(s, CONTENT, id, layer), id).toBe(true);
    }
  });
  it("bp-ore-lab can only be bought after the first relocation, and it stays after the next", () => {
    const s = newGame(0);
    s.blueprints.unspent = 100;
    expect(buyBlueprintUpgrade(s, CONTENT, "bp-ore-lab")).toBe(false);
    s.stats.relocations = 1;
    expect(buyBlueprintUpgrade(s, CONTENT, "bp-ore-lab")).toBe(true);
    expect(s.blueprints.unspent).toBe(80);
    s.earnedAllTime = 1e30;
    expect(relocate(s)).toBeGreaterThan(0);
    expect(s.blueprints.upgrades).toContain("bp-ore-lab");
  });
  it("material producers are bound to their home layer; process machines go in any layer", () => {
    const home = { pump: "lake", extractor: "magma", "catalyst-rig": "ruins" } as const;
    for (const [id, layer] of Object.entries(home)) {
      expect(def(id).homeLayer).toBe(layer);
      expect(canPlace(def(id), layer)).toBe(true);
      expect(canPlace(def(id), "bedrock")).toBe(false);
    }
    const s = lab(1300);
    expect(buyMachine(s, CONTENT, "pump", "bedrock")).toBe(false);
    expect(buyMachine(s, CONTENT, "pump", "lake")).toBe(true);
    for (const id of ["crusher", "washer", "chem-plant", "crystallizer"]) {
      expect(def(id).homeLayer).toBeUndefined();
      for (const l of CONTENT.layers) expect(canPlace(def(id), l.id), `${id} ${l.id}`).toBe(true);
    }
    // 材料の機械は、着いていない層には置けない（その段は、その層に着くまで使えない）
    const early = lab(600);
    expect(buyMachine(early, CONTENT, "extractor", "magma")).toBe(false);
  });
  it("producer prices at home are about the sticker price (Ruling AF)", () => {
    const at = (id: string, layer: string) =>
      def(id).baseCost * CONTENT.layers.find((l) => l.id === layer)!.costMul;
    expect(at("pump", "lake")).toBeCloseTo(20_000_000, 3);
    expect(at("extractor", "magma")).toBeCloseTo(200_000_000, 3);
    expect(at("catalyst-rig", "ruins")).toBeCloseTo(2_000_000_000, 3);
  });
});

describe("ore processing: achievements", () => {
  it("process-1 for placing a process machine, process-5 for shipping ×5 ore", () => {
    const s = bedrockLine(lab(1300));
    checkAchievements(s, CONTENT);
    expect(s.achievements).not.toContain("process-1");
    buyMachines(s, CONTENT, "crusher", "bedrock", 5);
    buyMachines(s, CONTENT, "washer", "bedrock", 7);
    buyMachines(s, CONTENT, "chem-plant", "bedrock", 10);
    buyMachines(s, CONTENT, "crystallizer", "bedrock", 20);
    expect(checkAchievements(s, CONTENT)).toContain("process-1");
    // 最後の段に触媒が無い：×5 の鉱石はまだ無い
    buyMachines(s, CONTENT, "pump", "lake", 7);
    buyMachines(s, CONTENT, "extractor", "magma", 10);
    expect(checkAchievements(s, CONTENT)).not.toContain("process-5");
    buyMachine(s, CONTENT, "catalyst-rig", "ruins");
    expect(checkAchievements(s, CONTENT)).toContain("process-5");
  });
});
