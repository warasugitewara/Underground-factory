import { describe, expect, it, vi } from "vite-plus/test";
import { CONTENT } from "../content";
import { buyMachines } from "../core/actions";
import { computeRates, type Rates } from "../core/rates";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { LiveRates, RATES_EVERY_S } from "./live-rates";
import { beltSpeed } from "./scene-logic";

/** 表土で掘って運び、地上から出荷している状態。 */
function working(): GameState {
  const s = newGame(0);
  s.money = 1e12;
  buyMachines(s, CONTENT, "drill", "topsoil", 3);
  buyMachines(s, CONTENT, "belt", "topsoil", 3);
  buyMachines(s, CONTENT, "ship-depot", "surface", 3);
  return s;
}
function setup() {
  const state = working();
  let rates = computeRates(state, CONTENT);
  const game = { state, rates: vi.fn(() => rates) };
  return { game, live: new LiveRates(game, CONTENT), setRates: (r: Rates) => (rates = r) };
}

describe("LiveRates", () => {
  it("はじめのフレームですぐ聞き、あとは間をあけて聞く", () => {
    const { game, live } = setup();
    expect(live.live).toBeNull();
    live.update(0.01);
    expect(game.rates).toHaveBeenCalledTimes(1);
    expect(live.live?.layers.has("topsoil")).toBe(true);
    expect(live.lines.map((l) => l.layer)).toEqual(["topsoil"]);
    live.update(RATES_EVERY_S / 2);
    expect(game.rates).toHaveBeenCalledTimes(1);
    live.update(RATES_EVERY_S / 2);
    expect(game.rates).toHaveBeenCalledTimes(2);
  });
  it("レートが同じあいだは同じ数字のまま。レートか状態が替わったら作り直す", () => {
    const { game, live, setRates } = setup();
    live.update(1);
    const first = live.live;
    live.update(1);
    expect(live.live).toBe(first);
    buyMachines(game.state, CONTENT, "drill", "topsoil", 5);
    const more = computeRates(game.state, CONTENT);
    setRates(more);
    live.update(1);
    const second = live.live;
    expect(second).not.toBe(first);
    expect(live.lines).toBe(more.lines);
    // はじめから・読み込み：状態だけが入れ替わる
    game.state = working();
    live.update(1);
    expect(live.live).not.toBe(second);
  });
  it("ベルトは毎フレーム、聞いたときの流れの速さで進む", () => {
    const { live } = setup();
    live.update(0.05);
    live.update(0.05);
    const line = live.lines[0]!;
    const speed = beltSpeed(line.ore + line.ingot, 1);
    expect(speed).toBeGreaterThan(0);
    expect(live.belts.distOf("topsoil")).toBeCloseTo(speed * 0.1, 9);
  });
});
