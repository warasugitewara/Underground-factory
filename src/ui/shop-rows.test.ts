import { describe, it, expect } from "vite-plus/test";
import { CONTENT, t } from "../content";
import { buyMachine, bulkQuote, machinePrice } from "../core/actions";
import { formatJa } from "../core/numbers";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { machineRow } from "./shop-rows";

const c = CONTENT;
const def = (id: string) => c.machines.find((m) => m.id === id)!;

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
