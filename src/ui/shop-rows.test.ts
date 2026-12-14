import { describe, it, expect } from "vite-plus/test";
import { CONTENT, t } from "../content";
import { buyMachine, bulkQuote, machinePrice } from "../core/actions";
import { formatCount, formatJa } from "../core/numbers";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { rateUnit, setRateUnit } from "./rate-unit";
import { digSaveEffect, digText, formatGain, gainEffect, machineRow, waitText } from "./shop-rows";

const c = CONTENT;
const def = (id: string) => c.machines.find((m) => m.id === id)!;

function put(s: GameState, type: string, layer: string, n: number) {
  for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
}

function game(depth: number, money: number): GameState {
  const s = newGame(0);
  s.depth = depth;
  s.money = money;
  return s;
}

describe("machineRow: buy amount", () => {
  it("×1 shows the price of one, buys one", () => {
    const row = machineRow(game(0, 15), c, def("drill"), "topsoil", 1);
    expect(row.costText).toBe("15 G");
    expect(row.amountText).toBeUndefined();
    expect(row.buyCount).toBe(1);
    expect(row.affordable).toBe(true);
    expect(row.placement).toBe("layer");
  });

  it("×10 shows the total for ten, and is disabled until all ten can be paid for", () => {
    const s = game(0, 0);
    const total = bulkQuote(s, c, def("drill"), "topsoil", 10).total;
    const short = machineRow(game(0, total - 1), c, def("drill"), "topsoil", 10);
    expect(short.costText).toBe(t("ui.moneyValue", { n: total.toLocaleString("ja-JP") }));
    expect(short.amountText).toBe("×10");
    expect(short.buyCount).toBe(10);
    expect(short.affordable).toBe(false);
    expect(machineRow(game(0, total), c, def("drill"), "topsoil", 10).affordable).toBe(true);
  });

  it("max shows how many and their total; with none affordable, the price of one", () => {
    const s = game(0, 1_000);
    const q = bulkQuote(s, c, def("drill"), "topsoil", "max");
    const row = machineRow(s, c, def("drill"), "topsoil", "max");
    expect(q.count).toBeGreaterThan(1);
    expect(row.amountText).toBe(`×${q.count}`);
    expect(row.buyCount).toBe(q.count);
    expect(row.affordable).toBe(true);
    const broke = machineRow(game(0, 0), c, def("drill"), "topsoil", "max");
    expect(broke.costText).toBe("15 G");
    expect(broke.amountText).toBeUndefined();
    expect(broke.buyCount).toBe(1);
    expect(broke.affordable).toBe(false);
  });

  it("surface and frontier machines are priced where they go", () => {
    const s = game(60, 1e9);
    const depot = machineRow(s, c, def("ship-depot"), "bedrock", 10);
    expect(depot.costText).toBe(
      t("ui.moneyValue", {
        n: bulkQuote(s, c, def("ship-depot"), "surface", 10).total.toLocaleString("ja-JP"),
      }),
    );
    expect(depot.placement).toBe("surface");
  });

  it("counts what is placed in the chosen layer", () => {
    const s = game(60, 1e9);
    for (let i = 0; i < 3; i++) buyMachine(s, c, "drill", "bedrock");
    buyMachine(s, c, "drill", "topsoil");
    expect(machineRow(s, c, def("drill"), "bedrock", 1).count).toBe(3);
    expect(machineRow(s, c, def("drill"), "topsoil", 1).count).toBe(1);
  });
});

describe("machineRow: machines bound to a layer", () => {
  it("on another layer: still listed, cannot be bought, says where it goes", () => {
    const s = game(900, 1e30);
    const row = machineRow(s, c, def("gen-geo"), "topsoil", 1);
    expect(row.affordable).toBe(false);
    expect(row.home).toEqual({
      layer: "magma",
      only: "マグマ層専用",
      why: "マグマ層専用（マグマの熱を使う）",
      go: "マグマ層へ",
      goLabel: "置く層をマグマ層にする",
      here: false,
      open: true,
    });
  });

  it("on its home layer: bought as usual, still says it belongs there", () => {
    const s = game(900, 1e30);
    const row = machineRow(s, c, def("gen-geo"), "magma", 1);
    expect(row.affordable).toBe(true);
    expect(row.costText).toBe(
      t("ui.moneyValue", { n: formatJa(machinePrice(s, c, def("gen-geo"), "magma")) }),
    );
    expect(row.home?.here).toBe(true);
    expect(row.home?.why).toBe("マグマ層専用（マグマの熱を使う）");
  });

  it("old saves: machines already placed elsewhere are counted there", () => {
    const s = game(900, 1e30);
    s.machines.push({ id: 1, type: "gen-hydro", layer: "topsoil", slot: 0 });
    const row = machineRow(s, c, def("gen-hydro"), "topsoil", 1);
    expect(row.count).toBe(1);
    expect(row.affordable).toBe(false);
    expect(row.home?.go).toBe("地底湖へ");
  });

  it("machines that go anywhere have no home", () => {
    expect(machineRow(game(900, 0), c, def("gen-coal"), "magma", 1).home).toBeUndefined();
  });
});

describe("machineRow: what buying adds", () => {
  /** 表土に、採掘 drills 台・ベルト belts 本・出荷 1 つ。猫の機嫌は 0（倍率なし）。 */
  function line(drills: number, belts: number): GameState {
    const s = game(0, 0);
    s.cat.mood = 0;
    put(s, "drill", "topsoil", drills);
    put(s, "belt", "topsoil", belts);
    put(s, "ship-depot", "surface", 1);
    return s;
  }

  it("shows the money per second one more adds", () => {
    const row = machineRow(line(1, 1), c, def("drill"), "topsoil", 1);
    expect(row.effect).toEqual({ text: "買うと +1.00/秒", tone: "up" });
  });

  it("shows what the chosen amount adds", () => {
    const row = machineRow(line(1, 2), c, def("drill"), "topsoil", 10);
    // 運搬 6・出荷 6 まで：+5
    expect(row.effect).toEqual({ text: "買うと +5.00/秒", tone: "up" });
  });

  it("explains a gain of about 0 with the stage that limits", () => {
    const row = machineRow(line(4, 1), c, def("drill"), "topsoil", 1);
    expect(row.effect).toEqual({ text: "いまは運搬がボトルネック", tone: "flat" });
    expect(machineRow(line(1, 1), c, def("belt"), "topsoil", 1).effect).toEqual({
      text: "いまは採掘がボトルネック",
      tone: "flat",
    });
  });

  it("says shipping is at its limit", () => {
    const row = machineRow(line(10, 4), c, def("drill"), "topsoil", 1);
    expect(row.effect).toEqual({ text: "出荷が上限", tone: "flat" });
  });

  it("gives diggers in meters per second, with the time saved to the next layer", () => {
    const s = game(0, 0);
    s.cat.mood = 0;
    const row = machineRow(s, c, def("digger"), "topsoil", 1);
    // 0.005 m/秒（既定は /秒）
    expect(row.effect).toEqual({ text: "深さ +5.00mm/秒", tone: "info" });
    expect(row.saved?.text).toBe(`${t(CONTENT.layers[1]!.nameKey)}まで あと3時間`); // 速さ 0 から
    const ten = machineRow(s, c, def("digger"), "topsoil", 10);
    expect(ten.effect?.text).toBe("深さ +5.00cm/秒");
    const has = game(0, 0);
    has.cat.mood = 0;
    put(has, "digger", "topsoil", 1);
    expect(machineRow(has, c, def("digger"), "topsoil", 1).saved?.text).toMatch(/まで あと.+→.+/);
    // 硬い層では小さな mm/秒
    s.depth = 3_000;
    expect(machineRow(s, c, def("digger"), "topsoil", 1).effect?.text).toMatch(
      /^深さ \+0\.\d+mm\/秒$/,
    );
    expect(machineRow(s, c, def("drill"), "topsoil", 1).saved).toBeUndefined();
  });

  it("gives generators their power and the money it unlocks", () => {
    const s = game(60, 0);
    s.cat.mood = 0;
    put(s, "drill", "topsoil", 30);
    put(s, "belt", "topsoil", 10);
    put(s, "smelter", "topsoil", 10);
    put(s, "gen-coal", "topsoil", 1);
    put(s, "ship-depot", "surface", 10);
    const gen = machineRow(s, c, def("gen-coal"), "topsoil", 1);
    expect(gen.effect?.text).toMatch(/^電力 \+10・買うと \+[\d.]+\/秒$/);
    expect(gen.effect?.tone).toBe("up");
    expect(machineRow(s, c, def("smelter"), "topsoil", 1).effect).toEqual({
      text: "電力が足りない",
      tone: "flat",
    });
    // 電力が足りていれば、電力だけ
    put(s, "gen-coal", "topsoil", 5);
    expect(machineRow(s, c, def("gen-coal"), "topsoil", 1).effect).toEqual({
      text: "電力 +10",
      tone: "info",
    });
  });

  it("shows a loss when a powered machine makes power short", () => {
    const s = game(60, 0);
    s.cat.mood = 0;
    put(s, "drill", "topsoil", 40); // 40
    put(s, "belt", "topsoil", 14); // 42
    put(s, "smelter", "topsoil", 10); // 40、使う 20
    put(s, "gen-coal", "topsoil", 2); // 20 ちょうど
    put(s, "ship-depot", "surface", 10);
    // 電気で動く採掘機を足すと電力が足りなくなり、精錬が遅くなって、増える鉱石より減るインゴットが大きい
    const row = machineRow(s, c, def("drill-fast"), "topsoil", 1);
    expect(row.effect?.tone).toBe("down");
    // この買い物で足りなくなる
    expect(row.effect?.text).toMatch(/^買うと −[\d.]+\/秒（電力が足りなくなる）$/);
  });

  it("has no effect line for machines bought for another layer, or the cat", () => {
    const s = game(1200, 0);
    expect(machineRow(s, c, def("gen-geo"), "topsoil", 1).effect).toBeUndefined();
    expect(machineRow(s, c, def("auto-feeder"), "topsoil", 1).effect).toBeUndefined();
  });
});

describe("machineRow: time until affordable", () => {
  it("shows how long at the current income, only while it cannot be bought", () => {
    const s = game(0, 0);
    s.cat.mood = 0;
    put(s, "drill", "topsoil", 1);
    put(s, "belt", "topsoil", 1);
    put(s, "ship-depot", "surface", 1); // 1 G/秒
    s.money = machinePrice(s, c, def("belt"), "topsoil") - 12;
    expect(machineRow(s, c, def("belt"), "topsoil", 1).wait).toBe("あと12秒");
    s.money += 12;
    expect(machineRow(s, c, def("belt"), "topsoil", 1).wait).toBeUndefined();
  });

  it("has nothing to show without income", () => {
    expect(machineRow(game(0, 0), c, def("drill"), "topsoil", 1).wait).toBeUndefined();
  });
});

describe("waitText", () => {
  it.each([
    [10, 0, 1, "あと10秒"],
    [10, 9.5, 1, "あと1秒"],
    [600, 0, 1, "あと10分"],
    [61, 0, 1, "あと2分"],
    [3 * 3600, 0, 1, "あと3時間"],
    [5_400, 0, 1, "あと2時間"],
    [3_600, 0, 1, "あと1時間"],
    [3_660, 0, 1, "あと2時間"], // 61分を「あと1時間」と短く言わない
    [1e9, 0, 1, undefined],
    [10, 0, 0, undefined],
    [10, 20, 1, undefined],
    [10, 0, Number.NaN, undefined],
  ])("cost %d, money %d, %d/秒 → %s", (cost, money, perSec, text) => {
    expect(waitText(cost, money, perSec)).toBe(text);
  });
});

describe("gainEffect: one-off upgrades", () => {
  it("names each kind of gain", () => {
    const g = { money: 0, meters: 0, power: 0, click: 0, reason: null };
    expect(gainEffect({ ...g, money: 1234 }, c)).toEqual({ text: "買うと +1,234/秒", tone: "up" });
    expect(gainEffect({ ...g, click: 2 }, c)).toEqual({ text: "クリック1回 +2.00 G", tone: "up" });
    expect(gainEffect({ ...g, meters: 0.5, reason: { kind: "dig" } }, c)).toEqual({
      text: "深さ +50.0cm/秒",
      tone: "info",
    });
    expect(gainEffect({ ...g, reason: { kind: "powerSpare" } }, c)).toEqual({
      text: "電力は足りている",
      tone: "flat",
    });
    expect(gainEffect({ ...g, reason: { kind: "smeltSpare" } }, c)?.text).toBe("精錬は足りている");
    expect(gainEffect({ ...g, reason: { kind: "shipSpare" } }, c)?.text).toBe("出荷は足りている");
    expect(gainEffect({ ...g, reason: { kind: "other" } }, c)?.text).toBe("いまは増えない");
    expect(gainEffect({ ...g, reason: { kind: "dig" } }, c)?.text).toBe(
      "深さが進む（お金は増えない）",
    );
    expect(gainEffect({ ...g, reason: { kind: "notPlaced" } }, c)?.text).toBe("まだ置いていない");
    expect(gainEffect({ ...g, reason: { kind: "powerRunsOut" } }, c)?.text).toBe(
      "電力が足りなくなる",
    );
    expect(
      gainEffect({ ...g, reason: { kind: "bottleneck", stage: "transport", layer: "bedrock" } }, c)
        ?.text,
    ).toBe("岩盤：運搬がボトルネック");
    expect(gainEffect({ ...g, reason: { kind: "together", stage: "transport" } }, c)?.text).toBe(
      "運搬も同じだけ詰まっている（一緒に増やす）",
    );
    expect(
      gainEffect({ ...g, reason: { kind: "together", stage: "mine", layer: "bedrock" } }, c)?.text,
    ).toBe("岩盤：採掘も同じだけ詰まっている（一緒に増やす）");
    expect(gainEffect({ ...g, money: 0.004567 }, c)?.text).toBe("買うと +0.00456/秒");
    expect(gainEffect(g, c)).toBeUndefined();
  });
});

describe("digText in /秒 (default): unit by size, floored to 3 digits", () => {
  it.each([
    [2, "深さ +2.00m/秒"],
    [1, "深さ +1.00m/秒"],
    [0.999, "深さ +99.9cm/秒"],
    [0.01, "深さ +1.00cm/秒"],
    [0.005, "深さ +5.00mm/秒"],
    [0.0138, "深さ +1.38cm/秒"],
    [0.00138, "深さ +1.38mm/秒"],
    [3e-4, "深さ +0.300mm/秒"],
    [8.83e-5, "深さ +0.0883mm/秒"],
    [1.38e-5, "深さ +0.0138mm/秒"],
    [1.23e-7, "深さ +0.000123mm/秒"],
    [1e-6, "深さ +0.00100mm/秒"],
  ])("%d m/秒 → %s", (mps, text) => {
    expect(digText(mps)).toBe(text);
  });

  it("never rounds up", () => {
    expect(digText(0.0099999)).toBe("深さ +9.99mm/秒");
  });
});

describe("digText: depth gain in the chosen time unit, floored to 3 digits", () => {
  it.each([
    [2, "深さ +2.00m/秒", "深さ +7,200m/時"],
    [1, "深さ +1.00m/秒", "深さ +3,600m/時"],
    [0.5, "深さ +50.0cm/秒", "深さ +1,800m/時"],
    [0.005, "深さ +5.00mm/秒", "深さ +18.0m/時"],
    [3e-4, "深さ +0.300mm/秒", "深さ +1.08m/時"],
    [8.83e-5, "深さ +0.0883mm/秒", "深さ +31.7cm/時"],
    [7.07e-6, "深さ +0.00707mm/秒", "深さ +2.54cm/時"],
    [1e-6, "深さ +0.00100mm/秒", "深さ +3.60mm/時"],
    [6.3e-7, "深さ +0.000630mm/秒", "深さ +2.26mm/時"],
  ])("%d m/秒 → %s / %s", (mps, sec, hour) => {
    expect(digText(mps, "sec")).toBe(sec);
    expect(digText(mps, "hour")).toBe(hour);
  });

  it("defaults to /秒 and follows the chosen unit", () => {
    expect(rateUnit()).toBe("sec");
    expect(digText(0.005)).toBe("深さ +5.00mm/秒");
    setRateUnit("hour");
    try {
      expect(digText(0.005)).toBe("深さ +18.0m/時");
    } finally {
      setRateUnit("sec");
    }
  });

  it("never rounds up", () => {
    // 0.0019999… m/秒 × 3600 = 7.19999… m/時、×1000 = 1.99999… mm/秒
    expect(digText(0.0019999999, "hour")).toBe("深さ +7.19m/時");
    expect(digText(0.0019999999, "sec")).toBe("深さ +1.99mm/秒");
  });
});

describe("digSaveEffect: time to the next layer, before to after", () => {
  const next = CONTENT.layers[1]!;
  const name = t(next.nameKey);
  const D = next.startDepth;
  it("shows before to after with the top bar's time format", () => {
    expect(digSaveEffect(0, c, D / 1800, D / 1800)?.text).toBe(`${name}まで あと30分→15分`);
    expect(digSaveEffect(0, c, D / 1800, D / 1800)?.tone).toBe("info");
  });
  it("rate 0: only the after time", () => {
    expect(digSaveEffect(0, c, 0, D / 600)?.text).toBe(`${name}まで あと10分`);
  });
  it("hidden when both format to the same text", () => {
    expect(digSaveEffect(0, c, D / 36_000, D / 1e9)).toBeUndefined();
  });
  it("hidden past the last layer or without a dig gain", () => {
    const last = CONTENT.layers[CONTENT.layers.length - 1]!;
    expect(digSaveEffect(last.startDepth, c, 1, 1)).toBeUndefined();
    expect(digSaveEffect(0, c, 1, 0)).toBeUndefined();
  });
});

describe("formatGain", () => {
  it.each([
    [1234, "1,234"],
    [0.019, "0.01"],
    [0.009999, "0.00999"],
    [0.004567, "0.00456"],
    [0.001, "0.00100"],
    [0, "0"],
  ])("%d → %s", (n, text) => {
    expect(formatGain(n)).toBe(text);
  });
});

describe("machineRow: merging into 改良型 / 上位型", () => {
  /** 表土に採掘・運搬・出荷のそろった、収入のある工場。 */
  function factory(belts: number): GameState {
    const s = game(60, 0);
    put(s, "drill", "topsoil", 60);
    put(s, "belt", "topsoil", belts);
    put(s, "ship-depot", "surface", 20);
    return s;
  }

  it("has no merge button with 9 of a kind in the layer", () => {
    const s = factory(9);
    s.money = 1e9;
    expect(machineRow(s, c, def("belt"), "topsoil", 1).merges).toBeUndefined();
    // ほかの層には無い
    expect(machineRow(factory(12), c, def("belt"), "bedrock", 1).merges).toBeUndefined();
  });

  it("with 10 or more: a 改良型 button with its cost, what it adds, and the units kept", () => {
    const s = factory(12);
    s.money = 1e9;
    const row = machineRow(s, c, def("belt"), "topsoil", 1);
    expect(row.count).toBe(12);
    expect(row.merges).toHaveLength(1);
    const mg = row.merges![0]!;
    expect(mg.tier).toBe(2);
    expect(mg.label).toBe("改良型にまとめる（10台→1台）");
    const cost = 2 * machinePrice(s, c, def("belt"), "topsoil");
    expect(mg.costText).toBe(t("ui.moneyValue", { n: cost.toLocaleString("ja-JP") }));
    expect(mg.count).toBe(1);
    expect(mg.affordable).toBe(true);
    expect(mg.effect?.tone).toBe("up");
    expect(mg.effect?.text).toMatch(/^まとめると \+.+\/秒$/);
    expect(mg.ariaLabel).toBe(
      `ベルトコンベアを改良型にまとめる（10台→1台）（1回・${mg.costText}）`,
    );
  });

  it("follows the buy amount, limited by the groups there and by money", () => {
    const s = factory(35);
    s.money = 1e9;
    const max = machineRow(s, c, def("belt"), "topsoil", "max").merges![0]!;
    expect(max.count).toBe(3);
    expect(max.amountText).toBe("3回");
    const one = 2 * machinePrice(s, c, def("belt"), "topsoil");
    s.money = one * 2.5;
    expect(machineRow(s, c, def("belt"), "topsoil", 10).merges![0]!.count).toBe(2);
  });

  it("shows the time until it can be paid for", () => {
    const s = factory(10);
    s.money = 0;
    const mg = machineRow(s, c, def("belt"), "topsoil", 1).merges![0]!;
    expect(mg.affordable).toBe(false);
    expect(mg.wait).toMatch(/^あと/);
  });

  it("offers 上位型 once 10 改良型 are there", () => {
    const s = factory(0);
    for (let i = 0; i < 10; i++) {
      s.machines.push({ id: s.nextMachineId++, type: "belt", layer: "topsoil", slot: i, tier: 2 });
    }
    s.money = 1e12;
    const row = machineRow(s, c, def("belt"), "topsoil", 1);
    expect(row.count).toBe(100);
    expect(row.merges!.map((m) => [m.tier, m.label])).toEqual([
      [3, "上位型にまとめる（改良型10台→1台）"],
    ]);
    expect(row.merges![0]!.costText).toBe(
      t("ui.moneyValue", { n: formatCount(20 * machinePrice(s, c, def("belt"), "topsoil")) }),
    );
  });

  it("never for the cat's machines", () => {
    const s = game(0, 1e12);
    const cat = c.machines.find((m) => m.stage === "cat")!;
    put(s, cat.id, "surface", 12);
    expect(machineRow(s, c, cat, "topsoil", 1).merges).toBeUndefined();
  });
});
