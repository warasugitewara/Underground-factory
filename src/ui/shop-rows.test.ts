import { describe, it, expect } from "vite-plus/test";
import { CONTENT, t } from "../content";
import { buyMachine, bulkQuote, machinePrice } from "../core/actions";
import { formatJa } from "../core/numbers";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { gainEffect, machineRow, waitText } from "./shop-rows";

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
    expect(row.effect).toEqual({ text: "今は運搬がボトルネック", tone: "flat" });
    expect(machineRow(line(1, 1), c, def("belt"), "topsoil", 1).effect).toEqual({
      text: "今は採掘がボトルネック",
      tone: "flat",
    });
  });

  it("says shipping is at its limit", () => {
    const row = machineRow(line(10, 4), c, def("drill"), "topsoil", 1);
    expect(row.effect).toEqual({ text: "出荷が上限", tone: "flat" });
  });

  it("gives diggers in meters per second", () => {
    const s = game(0, 0);
    s.cat.mood = 0;
    const row = machineRow(s, c, def("digger"), "topsoil", 1);
    expect(row.effect).toEqual({ text: "深さ +0.005m/秒（お金は増えない）", tone: "info" });
    const ten = machineRow(s, c, def("digger"), "topsoil", 10);
    expect(ten.effect?.text).toBe("深さ +0.05m/秒（お金は増えない）");
    // 硬い層でも 0 にしない（上から2桁）
    s.depth = 3_000;
    expect(machineRow(s, c, def("digger"), "topsoil", 1).effect?.text).toMatch(
      /^深さ \+0\.0+[1-9]\d?m\/秒（お金は増えない）$/,
    );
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
    expect(row.effect?.text).toMatch(/^買うと −[\d.]+\/秒（電力が足りない）$/);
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
    expect(gainEffect({ ...g, money: 1234 })).toEqual({ text: "買うと +1,234/秒", tone: "up" });
    expect(gainEffect({ ...g, click: 2 })).toEqual({ text: "クリック1回 +2.00 G", tone: "up" });
    expect(gainEffect({ ...g, meters: 0.5, reason: { kind: "dig" } })).toEqual({
      text: "深さ +0.50m/秒（お金は増えない）",
      tone: "info",
    });
    expect(gainEffect({ ...g, reason: { kind: "powerSpare" } })).toEqual({
      text: "電力は足りている",
      tone: "flat",
    });
    expect(gainEffect({ ...g, reason: { kind: "smeltSpare" } })?.text).toBe("精錬は足りている");
    expect(gainEffect({ ...g, reason: { kind: "shipSpare" } })?.text).toBe("出荷は足りている");
    expect(gainEffect({ ...g, reason: { kind: "other" } })?.text).toBe("今は増えない");
    expect(gainEffect({ ...g, reason: { kind: "dig" } })?.text).toBe(
      "深さが進む（お金は増えない）",
    );
    expect(gainEffect(g)).toBeUndefined();
  });
});
