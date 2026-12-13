// 性能の見張り（時間は測らない：遅い機械でもぶれないように、機械の一覧を何台ぶん読んだかを数える）。
// 台数の索引・レートの使い回し・配置の使い回しが崩れて「毎回すべての機械をなめる」に戻ったら落ちる。
import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "./content";
import { layoutWorld, worldFrame } from "./render/world";
import { buyMachines, ownedCount } from "./core/actions";
import { upgradeGain } from "./core/purchase-gain";
import { computeLive, liveFor, machineNow } from "./core/live";
import { computeRates, ratesFor } from "./core/rates";
import { newGame } from "./core/state";
import { tick } from "./core/tick";
import type { GameState, MachineInstance } from "./core/types";
import { machineRow } from "./ui/shop-rows";

/** 機械の一覧を、要素を読んだ回数を数える Proxy に差し替える。 */
function counted(s: GameState): { reads: () => number; reset: () => void } {
  let n = 0;
  s.machines = new Proxy(s.machines, {
    get(target, key, recv) {
      if (typeof key === "string" && /^\d+$/.test(key)) n++;
      return Reflect.get(target, key, recv);
    },
  }) as MachineInstance[];
  return { reads: () => n, reset: () => void (n = 0) };
}

/** 7日遊んだ工場くらい（3,500台）。 */
function bigFactory(): GameState {
  const s = newGame(0);
  s.depth = 1_500;
  s.money = 1e300;
  const layers = CONTENT.layers.map((l) => l.id);
  for (let i = 0; i < 70; i++) {
    const layer = layers[i % layers.length]!;
    buyMachines(s, CONTENT, "drill", layer, 20);
    buyMachines(s, CONTENT, "belt", layer, 15);
    buyMachines(s, CONTENT, "smelter", layer, 10);
    buyMachines(s, CONTENT, "gen-coal", layer, 5);
  }
  expect(s.machines.length).toBe(3_500);
  return s;
}

describe("perf guard: work does not grow with the number of machines", () => {
  it("rates, a tick and counting read no machines once the index is built", () => {
    const s = bigFactory();
    const c = counted(s);
    computeRates(s, CONTENT); // 索引を作る（ここでは全部を読む）
    c.reset();
    computeRates(s, CONTENT);
    ratesFor(s, CONTENT);
    for (let i = 0; i < 10; i++) tick(s, CONTENT, 100, () => 0.5);
    for (const d of CONTENT.machines) ownedCount(s, d.id, "topsoil");
    // 索引が最新か確かめるため、索引を引くたびに最後の1台だけは読む（ティックごとの実績の判定で、
    // 「機械を◯台置く」・「ひとまとめ」・「上位型」も索引を引く）
    expect(c.reads()).toBeLessThanOrEqual(80);
  });

  it("a bulk buy of 1,000 reads a bounded number of machines, not 1,000 × 3,500", () => {
    const s = bigFactory();
    const c = counted(s);
    computeRates(s, CONTENT);
    c.reset();
    expect(buyMachines(s, CONTENT, "drill", "topsoil", 1_000)).toBe(1_000);
    expect(c.reads()).toBeLessThanOrEqual(5_000);
  });

  it("the shop rows and what each purchase adds read no machines once the index is built", () => {
    const s = bigFactory();
    const c = counted(s);
    const rows = () => {
      for (const d of CONTENT.machines) {
        for (const amount of [1, 10, "max"] as const) machineRow(s, CONTENT, d, "topsoil", amount);
      }
      for (const u of CONTENT.upgrades) upgradeGain(s, CONTENT, u.id);
    };
    rows(); // 索引を作る
    c.reset();
    rows();
    // 台数を引くたびに、索引が最新か確かめるため最後の1台だけを読む（行ごとに数回。全部はなめない）
    const calls = CONTENT.machines.length * 3 + CONTENT.upgrades.length;
    expect(c.reads()).toBeLessThanOrEqual(4 * calls);
    expect(4 * calls).toBeLessThan(s.machines.length / 5);
  });

  it("digging deeper does not place the machines again", () => {
    const s = bigFactory();
    const c = counted(s);
    layoutWorld(s, CONTENT);
    c.reset();
    for (let i = 0; i < 10; i++) {
      s.depth += 0.5;
      layoutWorld(s, CONTENT);
    }
    expect(c.reads()).toBeLessThanOrEqual(50);
  });

  it("the world frame the HUD reads 10 times a second (map height, dig face) reads no machines", () => {
    const s = bigFactory();
    const c = counted(s);
    const full = layoutWorld(s, CONTENT);
    c.reset();
    const f = worldFrame(s, CONTENT);
    expect(c.reads()).toBe(0);
    expect(f.height).toBe(full.height);
    expect(f.digFace).toEqual(full.digFace);
    expect(f.digChamber).toEqual(full.digChamber);
    expect(f.frontierY).toBe(full.frontierY);
  });

  it("the live numbers and the machine card's live rate read no machines once the index is built", () => {
    const s = bigFactory();
    const c = counted(s);
    const rates = computeRates(s, CONTENT); // 索引を作る
    c.reset();
    const live = liveFor(s, CONTENT, rates);
    for (let i = 0; i < 100; i++) expect(liveFor(s, CONTENT, rates)).toBe(live);
    computeLive(s, CONTENT, rates);
    for (const l of CONTENT.layers) machineNow(s, CONTENT, "drill", l.id, rates);
    expect(c.reads()).toBeLessThanOrEqual(50);
  });
});
