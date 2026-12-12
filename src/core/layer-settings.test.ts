import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import {
  activeLayerMuls,
  buySlot,
  layerSettingsKey,
  overclockedLayers,
  layerSettingsOpen,
  nextSlotCost,
  setModule,
  setOverclock,
  settingOf,
  slotCost,
} from "./layer-settings";
import { applyOffline } from "./offline";
import { relocate } from "./prestige";
import { computeRates, ratesFor, stageFlows } from "./rates";
import { newGame } from "./state";
import type { GameState, LayerSetting, ModuleKind } from "./types";

function game(depth = 60): GameState {
  const s = newGame(0);
  s.cat.mood = 0;
  s.depth = depth;
  s.money = 1e12;
  s.fever.nextSpawnAt = 1e15;
  return s;
}
function add(s: GameState, type: string, layer: string, n: number) {
  for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
}
/** 状態の設定をそのまま書く（行動の決まりを通さない。レートの式だけを見るテスト用）。 */
function set(s: GameState, layer: string, v: Partial<LayerSetting>) {
  s.layerSettings = {
    ...s.layerSettings,
    [layer]: { overclock: false, slots: 2, modules: [], ...v },
  };
}
const cap = (s: GameState, layer: string, stage: "mine" | "transport" | "smelt") =>
  stageFlows(s, CONTENT).layers.get(layer)![stage].capacity;

/** 岩盤に、電動の精錬機と電動でない採掘機、たっぷりの発電機。 */
function bedrock(): GameState {
  const s = game();
  add(s, "drill", "bedrock", 10); // 電動でない：10/秒
  add(s, "smelter", "bedrock", 5); // 電動：20/秒、電力 10
  add(s, "gen-coal", "bedrock", 20); // 発電 200
  return s;
}

describe("I3 overclock (Ruling AR, numbers Ruling AS)", () => {
  it("gives a powered machine x1.25 output for x5 power; unpowered machines are unaffected", () => {
    const s = bedrock();
    const before = computeRates(s, CONTENT);
    expect(before.powerUse).toBeCloseTo(10);
    expect(cap(s, "bedrock", "smelt")).toBeCloseTo(20);
    set(s, "bedrock", { overclock: true });
    const after = computeRates(s, CONTENT);
    expect(after.powerUse).toBeCloseTo(50);
    expect(cap(s, "bedrock", "smelt")).toBeCloseTo(25);
    expect(cap(s, "bedrock", "mine")).toBeCloseTo(10);
    expect(after.powerEfficiency).toBe(1);
  });

  it("generators, the surface and the frontier are unaffected; other layers too", () => {
    const s = bedrock();
    add(s, "smelter", "topsoil", 1);
    add(s, "ship-depot", "surface", 2);
    add(s, "heavy-digger", "frontier", 2); // 電動の掘削機
    const before = computeRates(s, CONTENT);
    const topBefore = cap(s, "topsoil", "smelt");
    set(s, "bedrock", { overclock: true });
    // 地上・最前線は層ではないので設定は効かない（セーブに書いてあっても）
    set(s, "surface", { overclock: true, modules: ["speed", "speed"] });
    set(s, "frontier", { overclock: true, modules: ["speed", "speed"] });
    const after = computeRates(s, CONTENT);
    expect(after.powerGen).toBe(before.powerGen);
    expect(after.digPower).toBeCloseTo(before.digPower);
    expect(stageFlows(s, CONTENT).ship.capacity).toBeCloseTo(12);
    expect(cap(s, "topsoil", "smelt")).toBeCloseTo(topBefore);
    // 電力は岩盤の精錬機の分だけ増える（2台の掘削機 4 と表土の精錬機 2 はそのまま）
    expect(after.powerUse - before.powerUse).toBeCloseTo(40);
  });

  it("a power shortage only lowers the efficiency: powered machines slow down, nothing stops", () => {
    const s = game();
    add(s, "drill", "bedrock", 30);
    add(s, "belt", "bedrock", 10);
    add(s, "smelter", "bedrock", 5); // 電力 10
    add(s, "gen-coal", "bedrock", 2); // 発電 20
    add(s, "ship-depot", "surface", 10);
    set(s, "bedrock", { overclock: true }); // 電力 50 > 20
    const r = computeRates(s, CONTENT);
    expect(r.powerUse).toBeCloseTo(50);
    expect(r.powerEfficiency).toBeCloseTo(0.4);
    // 精錬機 20 × 1.25 × 0.4 = 10、採掘機はそのまま
    expect(cap(s, "bedrock", "smelt")).toBeCloseTo(10);
    expect(cap(s, "bedrock", "mine")).toBeCloseTo(30);
    expect(r.moneyPerSec).toBeGreaterThan(0);
  });

  it("not available before 50 m: the switch does nothing there, and saved settings do not apply", () => {
    const s = bedrock();
    s.depth = 49;
    expect(layerSettingsOpen(s)).toBe(false);
    expect(setOverclock(s, CONTENT, "topsoil", true)).toBe(false);
    expect(buySlot(s, CONTENT, "topsoil")).toBe(false);
    set(s, "bedrock", { overclock: true });
    expect(computeRates(s, CONTENT).powerUse).toBeCloseTo(10);
    s.depth = BALANCE.layerSettingsDepth;
    expect(setOverclock(s, CONTENT, "topsoil", true)).toBe(true);
    expect(computeRates(s, CONTENT).powerUse).toBeCloseTo(50);
  });

  it("can be switched on and off for free, in every reached layer only", () => {
    const s = bedrock();
    const money = s.money;
    expect(setOverclock(s, CONTENT, "bedrock", true)).toBe(true);
    expect(setOverclock(s, CONTENT, "bedrock", true)).toBe(false);
    expect(setOverclock(s, CONTENT, "topsoil", true)).toBe(true);
    expect(setOverclock(s, CONTENT, "iron", true)).toBe(false); // まだ着いていない
    expect(setOverclock(s, CONTENT, "surface", true)).toBe(false);
    expect(setOverclock(s, CONTENT, "bedrock", false)).toBe(true);
    expect(s.money).toBe(money);
    expect(settingOf(s, "bedrock").overclock).toBe(false);
    expect(settingOf(s, "topsoil").overclock).toBe(true);
  });
});

describe("I4 module slots (Ruling AR, numbers Ruling AS)", () => {
  const withModules = (modules: ModuleKind[], overclock = false) => {
    const s = bedrock();
    set(s, "bedrock", { modules, overclock });
    return s;
  };

  it("speed: powered machines x1.25 output, x1.6 power", () => {
    const s = withModules(["speed"]);
    expect(cap(s, "bedrock", "smelt")).toBeCloseTo(25);
    expect(cap(s, "bedrock", "mine")).toBeCloseTo(10);
    expect(computeRates(s, CONTENT).powerUse).toBeCloseTo(16);
  });

  it("prod: item value x1.15, every affected machine x0.9 output, powered x1.3 power", () => {
    const s = withModules(["prod"]);
    expect(cap(s, "bedrock", "smelt")).toBeCloseTo(18);
    expect(cap(s, "bedrock", "mine")).toBeCloseTo(9);
    expect(computeRates(s, CONTENT).powerUse).toBeCloseTo(13);
  });

  it("eff: powered machines x0.7 power, output unchanged", () => {
    const s = withModules(["eff"]);
    expect(cap(s, "bedrock", "smelt")).toBeCloseTo(20);
    expect(computeRates(s, CONTENT).powerUse).toBeCloseTo(7);
  });

  it("two of the same module multiply; overclock and modules multiply", () => {
    expect(cap(withModules(["speed", "speed"]), "bedrock", "smelt")).toBeCloseTo(20 * 1.25 ** 2);
    expect(computeRates(withModules(["eff", "eff"]), CONTENT).powerUse).toBeCloseTo(10 * 0.49);
    const both = withModules(["speed", "prod"], true);
    expect(cap(both, "bedrock", "smelt")).toBeCloseTo(20 * 1.25 * 1.25 * 0.9);
    expect(cap(both, "bedrock", "mine")).toBeCloseTo(10 * 0.9);
    expect(computeRates(both, CONTENT).powerUse).toBeCloseTo(10 * 5 * 1.6 * 1.3);
  });

  it("prod raises money even when the line is bottlenecked elsewhere (shipping)", () => {
    const s = game();
    add(s, "drill", "bedrock", 20);
    add(s, "belt", "bedrock", 10);
    add(s, "smelter", "bedrock", 10);
    add(s, "gen-coal", "bedrock", 10);
    add(s, "ship-depot", "surface", 1); // 出荷 6/秒：ここで詰まる
    const before = computeRates(s, CONTENT);
    expect(before.lines.find((l) => l.layer === "bedrock")!.bottleneck).toBe("ship");
    set(s, "bedrock", { modules: ["prod"] });
    const after = computeRates(s, CONTENT);
    // 流れは出荷で決まったまま、値段だけ ×1.15
    expect(after.moneyPerSec).toBeCloseTo(before.moneyPerSec * 1.15);
  });

  it("slot prices per layer: 200,000 and 20,000,000 times the layer's cost multiplier", () => {
    const bed = CONTENT.layers.find((l) => l.id === "bedrock")!;
    expect(slotCost(CONTENT, "topsoil", 0)).toBe(200_000);
    expect(slotCost(CONTENT, "topsoil", 1)).toBe(20_000_000);
    expect(slotCost(CONTENT, "bedrock", 0)).toBe(200_000 * bed.costMul);
    expect(slotCost(CONTENT, "bedrock", 1)).toBe(20_000_000 * bed.costMul);
    const s = bedrock();
    s.money = 200_000 * bed.costMul;
    expect(nextSlotCost(s, CONTENT, "bedrock")).toBe(200_000 * bed.costMul);
    expect(buySlot(s, CONTENT, "bedrock")).toBe(true);
    expect(s.money).toBe(0);
    expect(nextSlotCost(s, CONTENT, "bedrock")).toBe(20_000_000 * bed.costMul);
    expect(buySlot(s, CONTENT, "bedrock")).toBe(false); // 払えない
    s.money = 1e12;
    expect(buySlot(s, CONTENT, "bedrock")).toBe(true);
    expect(nextSlotCost(s, CONTENT, "bedrock")).toBeNull();
    expect(buySlot(s, CONTENT, "bedrock")).toBe(false); // 2つまで
    expect(settingOf(s, "bedrock").slots).toBe(2);
    expect(settingOf(s, "topsoil").slots).toBe(0);
  });

  it("cannot fill an unbought slot; filling and swapping are free", () => {
    const s = bedrock();
    expect(setModule(s, CONTENT, "bedrock", 0, "speed")).toBe(false);
    expect(buySlot(s, CONTENT, "bedrock")).toBe(true);
    const money = s.money;
    expect(setModule(s, CONTENT, "bedrock", 1, "speed")).toBe(false); // 2つ目の枠は買っていない
    expect(setModule(s, CONTENT, "bedrock", 0, "speed")).toBe(true);
    expect(setModule(s, CONTENT, "bedrock", 0, "eff")).toBe(true);
    expect(settingOf(s, "bedrock").modules).toEqual(["eff"]);
    expect(setModule(s, CONTENT, "bedrock", 0, null)).toBe(true);
    expect(settingOf(s, "bedrock").modules).toEqual([]);
    expect(s.money).toBe(money);
  });

  it("not available before 50 m", () => {
    const s = game(20);
    expect(buySlot(s, CONTENT, "topsoil")).toBe(false);
    expect(s.money).toBe(1e12);
  });
});

describe("layer settings and the rest of the game", () => {
  it("the rates memo key includes the settings: toggling changes the rates", () => {
    const s = bedrock();
    add(s, "belt", "bedrock", 10);
    add(s, "ship-depot", "surface", 10);
    const r1 = ratesFor(s, CONTENT);
    expect(setOverclock(s, CONTENT, "bedrock", true)).toBe(true);
    const r2 = ratesFor(s, CONTENT);
    expect(r2).not.toBe(r1);
    expect(r2.powerUse).toBeCloseTo(50);
    expect(r2).toStrictEqual(computeRates(structuredClone(s), CONTENT));
    expect(buySlot(s, CONTENT, "bedrock")).toBe(true);
    // 枠を買っただけではレートは変わらない
    expect(ratesFor(s, CONTENT)).toBe(r2);
    expect(setModule(s, CONTENT, "bedrock", 0, "prod")).toBe(true);
    const r3 = ratesFor(s, CONTENT);
    expect(r3).not.toBe(r2);
    expect(r3).toStrictEqual(computeRates(structuredClone(s), CONTENT));
    expect(setModule(s, CONTENT, "bedrock", 0, "speed")).toBe(true);
    expect(ratesFor(s, CONTENT)).not.toBe(r3);
  });

  it("only reached content layers count: not unreached layers, not non-layer ids from a crafted save", () => {
    const s = bedrock();
    add(s, "smelter", "iron", 5); // 細工したセーブ：まだ着いていない層の機械
    const before = computeRates(s, CONTENT);
    const key = layerSettingsKey(s, CONTENT);
    for (const id of ["iron", "surface", "frontier", "nowhere"]) {
      set(s, id, { overclock: true, modules: ["speed", "speed"] });
    }
    expect(activeLayerMuls(s, CONTENT).size).toBe(0);
    expect(overclockedLayers(s, CONTENT)).toBe(0);
    expect(layerSettingsKey(s, CONTENT)).toBe(key);
    expect(computeRates(s, CONTENT)).toStrictEqual(before);
    // 着くと効く
    s.depth = 150;
    expect([...activeLayerMuls(s, CONTENT).keys()]).toEqual(["iron"]);
    expect(overclockedLayers(s, CONTENT)).toBe(1);
    expect(layerSettingsKey(s, CONTENT)).not.toBe(key);
    set(s, "bedrock", { overclock: true });
    expect([...activeLayerMuls(s, CONTENT).keys()]).toEqual(["bedrock", "iron"]);
    expect(overclockedLayers(s, CONTENT)).toBe(2);
  });

  it("achievements: overclock-1 and module-1 come right after the merge ones", () => {
    const ids = CONTENT.achievements.map((a) => a.id);
    expect(ids.slice(ids.indexOf("merge-3") + 1, ids.indexOf("merge-3") + 3)).toEqual([
      "overclock-1",
      "module-1",
    ]);
    const check = (id: string) => (s: GameState) =>
      CONTENT.achievements.find((a) => a.id === id)!.check(s, CONTENT);
    const s = bedrock();
    expect(check("overclock-1")(s)).toBe(false);
    expect(check("module-1")(s)).toBe(false);
    setOverclock(s, CONTENT, "bedrock", true);
    expect(check("overclock-1")(s)).toBe(true);
    buySlot(s, CONTENT, "bedrock");
    expect(check("module-1")(s)).toBe(false); // 枠を買っただけではまだ
    setModule(s, CONTENT, "bedrock", 0, "eff");
    expect(check("module-1")(s)).toBe(true);
  });

  it("relocation resets them, like money upgrades", () => {
    const s = bedrock();
    s.earnedAllTime = 1e20;
    setOverclock(s, CONTENT, "bedrock", true);
    buySlot(s, CONTENT, "bedrock");
    setModule(s, CONTENT, "bedrock", 0, "speed");
    expect(relocate(s)).toBeGreaterThan(0);
    expect(s.layerSettings).toEqual({});
  });

  it("offline progress uses them", () => {
    const build = (oc: boolean) => {
      const s = game();
      add(s, "drill", "bedrock", 20);
      add(s, "belt", "bedrock", 10);
      add(s, "smelter", "bedrock", 2);
      add(s, "gen-coal", "bedrock", 10);
      add(s, "ship-depot", "surface", 10);
      if (oc) setOverclock(s, CONTENT, "bedrock", true);
      s.money = 0;
      s.earnedThisRun = 0;
      return s;
    };
    const plain = build(false);
    const fast = build(true);
    const a = applyOffline(plain, CONTENT, 3_600_000);
    const b = applyOffline(fast, CONTENT, 3_600_000);
    expect(b.money).toBeCloseTo(computeRates(build(true), CONTENT).moneyPerSec * 3_600);
    expect(b.money).toBeGreaterThan(a.money);
  });
});
