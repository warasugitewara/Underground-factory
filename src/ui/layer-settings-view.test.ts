import { describe, it, expect } from "vite-plus/test";
import { CONTENT, t } from "../content";
import { buySlot, setModule, setOverclock } from "../core/layer-settings";
import { formatCount } from "../core/numbers";
import { settingGain } from "../core/purchase-gain";
import { computeRates } from "../core/rates";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { formatGain } from "./gain-text";
import { chips } from "./hud.svelte";
import { layerSettingsView } from "./layer-settings-view";

const c = CONTENT;
const bedMul = c.layers.find((l) => l.id === "bedrock")!.costMul;

function put(s: GameState, type: string, layer: string, n: number) {
  for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
}
function game(depth = 60, money = 1e12): GameState {
  const s = newGame(0);
  s.cat.mood = 0;
  s.depth = depth;
  s.money = money;
  return s;
}
/** 岩盤のライン：精錬（電動）がボトルネック、電力はたっぷり、出荷も足りている。 */
function line(): GameState {
  const s = game();
  put(s, "drill", "bedrock", 20);
  put(s, "belt", "bedrock", 10);
  put(s, "smelter", "bedrock", 2);
  put(s, "gen-coal", "bedrock", 10);
  put(s, "ship-depot", "surface", 10);
  return s;
}

describe("layerSettingsView (the 機械 tab's settings block)", () => {
  it("is hidden before 50 m and for places that are not layers", () => {
    expect(layerSettingsView(game(49), c, "topsoil")).toBeNull();
    expect(layerSettingsView(game(60), c, "surface")).toBeNull();
    expect(layerSettingsView(game(60), c, "iron")).toBeNull(); // まだ着いていない
    expect(layerSettingsView(game(50), c, "topsoil")).not.toBeNull();
  });

  it("shows the overclock switch with its income change, and the slot price with the wait", () => {
    const s = line();
    s.money = 0;
    const v = layerSettingsView(s, c, "bedrock")!;
    expect(v.label).toBe("岩盤の設定");
    expect(v.overclock.on).toBe(false);
    const g = settingGain(s, c, "bedrock", { overclock: true, slots: 0, modules: [] });
    expect(g.money).toBeGreaterThan(0);
    expect(v.overclock.effect).toEqual({ text: `+${formatGain(g.money)}/秒`, tone: "up" });
    expect(v.slots).toEqual([]);
    // 説明は枠を買う前から（選ぶ前に読めるように）
    expect(v.modules).toEqual([
      { kind: "speed", name: "速度", desc: "電動の機械が速さ×1.25・電力×1.6" },
      { kind: "prod", name: "生産性", desc: "この層の品物の値段×1.15・機械の速さ×0.9・電力×1.3" },
      { kind: "eff", name: "効率", desc: "電動の機械の電力×0.7" },
    ]);
    const cost = t("ui.moneyValue", { n: formatCount(200_000 * bedMul) });
    expect(v.buySlot).toMatchObject({ costText: cost, affordable: false });
    expect(v.buySlot!.wait).toMatch(/^あと\d+(秒|分|時間)$/);
    expect(v.buySlot!.ariaLabel).toBe(`岩盤のモジュールの枠を増やす（${cost}）`);
  });

  it("the preview is the real change: switching on, then off", () => {
    const s = line();
    const before = computeRates(s, c).moneyPerSec;
    const on = settingGain(s, c, "bedrock", { overclock: true, slots: 0, modules: [] });
    setOverclock(s, c, "bedrock", true);
    expect(computeRates(s, c).moneyPerSec - before).toBeCloseTo(on.money);
    const v = layerSettingsView(s, c, "bedrock")!;
    expect(v.overclock.on).toBe(true);
    expect(v.overclock.effect).toEqual({ text: `−${formatGain(on.money)}/秒`, tone: "down" });
  });

  it("each bought slot offers 空き and the three modules, each with what it changes", () => {
    const s = line();
    expect(buySlot(s, c, "bedrock")).toBe(true);
    let v = layerSettingsView(s, c, "bedrock")!;
    expect(v.buySlot!.costText).toBe(t("ui.moneyValue", { n: formatCount(20_000_000 * bedMul) }));
    expect(v.slots).toHaveLength(1);
    const slot = v.slots[0]!;
    expect(slot.label).toBe("枠1");
    expect(slot.module).toBeNull();
    expect(slot.choices.map((x) => [x.kind, x.name, x.selected])).toEqual([
      [null, "空き", true],
      ["speed", "速度", false],
      ["prod", "生産性", false],
      ["eff", "効率", false],
    ]);
    expect(slot.choices[0]!.effect).toBeUndefined();
    expect(slot.choices[1]!.desc).toBe("電動の機械が速さ×1.25・電力×1.6");
    expect(slot.choices[1]!.effect?.tone).toBe("up");
    expect(slot.choices[2]!.effect?.tone).toBe("up");
    // 効率：電力はもう足りているので増えない（わけを出す）
    expect(slot.choices[3]!.effect).toEqual({ text: "電力は足りている", tone: "flat" });
    expect(setModule(s, c, "bedrock", 0, "speed")).toBe(true);
    v = layerSettingsView(s, c, "bedrock")!;
    expect(v.slots[0]!.module).toBe("speed");
    expect(v.slots[0]!.choices[1]!.selected).toBe(true);
    expect(v.slots[0]!.choices[1]!.effect).toBeUndefined();
    // 外すと減る
    expect(v.slots[0]!.choices[0]!.effect?.tone).toBe("down");
    expect(buySlot(s, c, "bedrock")).toBe(true);
    v = layerSettingsView(s, c, "bedrock")!;
    expect(v.slots).toHaveLength(2);
    expect(v.buySlot).toBeUndefined();
  });

  it("uses the purchase-gain reason codes when a change adds nothing", () => {
    // 電動の機械が無い層
    const plain = game();
    put(plain, "drill", "bedrock", 5);
    put(plain, "belt", "bedrock", 5);
    put(plain, "ship-depot", "surface", 5);
    expect(layerSettingsView(plain, c, "bedrock")!.overclock.effect).toEqual({
      text: "まだ置いていない",
      tone: "flat",
    });
    // 電力が足りなくなる
    const tight = line();
    tight.machines = tight.machines.filter((m) => m.type !== "gen-coal" && m.type !== "smelter");
    put(tight, "smelter", "bedrock", 4); // 電力 8 → オーバークロックで 32
    put(tight, "gen-coal", "bedrock", 1); // 発電 10
    const eff = layerSettingsView(tight, c, "bedrock")!.overclock.effect!;
    expect(eff.tone).toBe("down");
    expect(eff.text).toMatch(/^−.+\/秒（電力が足りなくなる）$/);
    // 精錬は電動だが、詰まっているのは運搬（電動でない）
    const belt = line();
    belt.machines = belt.machines.filter((m) => m.type !== "belt");
    put(belt, "belt", "bedrock", 1);
    expect(layerSettingsView(belt, c, "bedrock")!.overclock.effect).toEqual({
      text: "いまは運搬がボトルネック",
      tone: "flat",
    });
  });
});

describe("the overclock chip", () => {
  it("shows while any layer is overclocked, with the number of layers", () => {
    const s = line();
    expect(chips(s, c, 1).some((x) => x.key === "overclock")).toBe(false);
    setOverclock(s, c, "bedrock", true);
    setOverclock(s, c, "topsoil", true);
    expect(chips(s, c, 1).find((x) => x.key === "overclock")?.label).toBe("オーバークロック 2層");
    setOverclock(s, c, "topsoil", false);
    expect(chips(s, c, 1).find((x) => x.key === "overclock")?.label).toBe("オーバークロック 1層");
  });
});

describe("layerSettingsView summary (the one line shown while the block is closed)", () => {
  it("says whether overclock is on and how many bought slots hold a module", () => {
    const s = line();
    expect(layerSettingsView(s, c, "bedrock")!.summary).toBe(
      "オーバークロック 切・モジュールの枠なし",
    );
    setOverclock(s, c, "bedrock", true);
    expect(buySlot(s, c, "bedrock")).toBe(true);
    expect(layerSettingsView(s, c, "bedrock")!.summary).toBe("オーバークロック 入・モジュール 0/1");
    setModule(s, c, "bedrock", 0, "speed");
    expect(layerSettingsView(s, c, "bedrock")!.summary).toBe("オーバークロック 入・モジュール 1/1");
  });
});
