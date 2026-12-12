import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { buyMachines } from "./actions";
import { BOT_CPS, runBot, type BotRun } from "./balance-bot";
import { pendingBlueprints } from "./prestige";
import { computeRates, type Rates } from "./rates";
import { newGame } from "./state";

const MIN = 60_000;
const HOUR = 60 * MIN;

describe("balance: the first minutes (5 clicks/s, 100ms ticks)", () => {
  let firstIncomeAt = -1;
  let lastTopsoil: Rates | null = null;
  const watch = (r: BotRun) => {
    const rates = computeRates(r.s, CONTENT);
    if (firstIncomeAt < 0 && rates.moneyPerSec > 0) firstIncomeAt = r.s.now;
    if (r.s.depth < 50) lastTopsoil = rates;
    return r.s.depth >= 50;
  };
  const active = runBot(CONTENT, {
    activeMs: 20 * MIN,
    offlineMs: 0,
    maxMs: 20 * MIN,
    stepMs: 100,
    stopWhen: watch,
  });

  it("first machine is affordable within 60s", () => {
    expect(active.firstMachineAt).toBeGreaterThanOrEqual(0);
    expect(active.firstMachineAt).toBeLessThanOrEqual(60_000);
  });
  it("first complete topsoil line earns within 3 minutes", () => {
    expect(firstIncomeAt).toBeGreaterThan(0);
    expect(firstIncomeAt).toBeLessThanOrEqual(3 * MIN);
  });
  it("reaches bedrock (50m) between 5 and 15 minutes", () => {
    expect(active.s.depth).toBeGreaterThanOrEqual(50);
    expect(active.s.now).toBeGreaterThanOrEqual(5 * MIN);
    expect(active.s.now).toBeLessThanOrEqual(15 * MIN);
  });
  it("machines out-dig and out-earn clicking by the time bedrock is reached", () => {
    // 岩盤に入る直前（表土）のレートで比べる
    const r = lastTopsoil!;
    expect(r.digPower).toBeGreaterThan(r.clickPower * BOT_CPS);
    expect(r.moneyPerSec).toBeGreaterThan(r.clickMoney * BOT_CPS);
  });
  it("an idle bot (clicks only the first 120s) reaches bedrock within 30 minutes", () => {
    const idle = runBot(CONTENT, {
      activeMs: 30 * MIN,
      offlineMs: 0,
      maxMs: 30 * MIN,
      clickUntilMs: 120_000,
      stopWhen: (r) => r.s.depth >= 50,
    });
    expect(idle.s.depth).toBeGreaterThanOrEqual(50);
    expect(idle.s.now).toBeLessThanOrEqual(30 * MIN);
  });
});

describe("balance: active play without breaks", () => {
  const run = runBot(CONTENT, {
    activeMs: 5 * HOUR,
    offlineMs: 0,
    maxMs: 5 * HOUR,
    stopWhen: (r) => !!r.layerAt.iron,
  });
  it("the iron layer (150m) takes about an hour of active play or more, but not all day", () => {
    expect(run.layerAt.iron).toBeDefined();
    expect(run.layerAt.iron!.active).toBeGreaterThanOrEqual(60 * MIN);
  });
});

describe("balance: mixed play (30 min sessions, then 8 h away)", () => {
  const run = runBot(CONTENT, {
    activeMs: 30 * MIN,
    offlineMs: 8 * HOUR,
    maxMs: 72 * HOUR,
    stepMs: 2_000,
  });
  const at = (id: string) => run.layerAt[id]?.at ?? Infinity;

  it("iron is not reached within the first session", () => {
    expect(at("iron")).toBeGreaterThan(30 * MIN);
  });
  it("each later layer takes at least one more session-and-night", () => {
    const ids = CONTENT.layers.map((l) => l.id);
    for (let i = 2; i < ids.length; i++) {
      expect(at(ids[i]!) - at(ids[i - 1]!), ids[i]).toBeGreaterThanOrEqual(8 * HOUR);
    }
  });
  it("the layer-bound generators are worth buying in their home layers", () => {
    const placed = (type: string, layer: string) =>
      run.s.machines.filter((m) => m.type === type && m.layer === layer).length;
    expect(placed("gen-hydro", "lake")).toBeGreaterThanOrEqual(1);
    expect(placed("gen-geo", "magma")).toBeGreaterThanOrEqual(1);
  });
  // Ruling AQ (I2 merges)：まとめると約8%速くなり、遺跡は1回分の「遊ぶ30分＋寝る8時間」（8.5時間）早く
  // 着く（42.5時間 = 5回分）。それでも「だいたい2日」なので、下限は 48 時間から 40 時間にした
  it("the ancient ruins (1200m) take at least 40 hours (about two days), but are reached within three (Ruling AQ, I2 merges)", () => {
    expect(at("ruins")).toBeGreaterThanOrEqual(40 * HOUR);
    expect(at("ruins")).toBeLessThanOrEqual(run.s.now);
  });
  it("the bot uses overclock and modules where its model shows a gain (Ruling AR)", () => {
    const sets = Object.values(run.s.layerSettings);
    expect(sets.some((x) => x.overclock)).toBe(true);
    expect(sets.some((x) => x.modules.length > 0)).toBe(true);
  });
  it("the first relocation is worth a blueprint after one to three days", () => {
    expect(run.blueprintAt).not.toBeNull();
    expect(run.blueprintAt!.at).toBeGreaterThanOrEqual(24 * HOUR);
    expect(run.blueprintAt!.at).toBeLessThanOrEqual(72 * HOUR);
  });
  // Ruling AQ (I2 merges)：安いものから買って3個まで（10個のうちの少し。前は2個まで）
  it("relocating after about three days buys only a small part of the blueprint upgrades: at most 3 (Ruling AQ, I2 merges)", () => {
    const pending = pendingBlueprints(run.s);
    // Ruling AZ：エンドコンテンツ（移転のあとに出るもの・それまで隠すもの：鉱石処理の研究）は、
    // はじめての移転で買えるものの一覧ではないので、上限の合計に入れない（上限は 15.6 のまま）
    const costs = CONTENT.blueprintUpgrades
      .filter((u) => u.unlock?.relocations === undefined && !u.unlock?.hidden)
      .map((u) => u.cost)
      .sort((a, b) => a - b);
    const total = costs.reduce((a, b) => a + b, 0);
    expect(pending).toBeGreaterThanOrEqual(1);
    expect(pending).toBeLessThan(0.2 * total);
    // 安いものから買っても1〜3個まで（Ruling AQ）
    let left = pending;
    let bought = 0;
    for (const cost of costs) {
      if (cost > left) break;
      left -= cost;
      bought++;
    }
    expect(bought).toBeGreaterThanOrEqual(1);
    expect(bought).toBeLessThanOrEqual(3);
  });
});

// 鉱石処理（I1・Ruling AV）はエンドコンテンツ：はじめての72時間には出てこない（上のテストは変わらない）。
describe("balance: ore processing in a later run (sanity)", () => {
  it("a full chain on one layer raises that line's money ×5", () => {
    const s = newGame(0);
    s.cat.mood = 0;
    s.fever.nextSpawnAt = 1e15;
    s.stats.relocations = 1;
    s.blueprints.upgrades = ["bp-ore-lab"];
    s.depth = 1300;
    s.money = 1e30;
    const buy = (type: string, layer: string, n: number) =>
      expect(buyMachines(s, CONTENT, type, layer, n), type).toBe(n);
    // 地底湖のライン：採掘 125/秒、精錬 128/秒。電力は水力発電機でたっぷり
    buy("drill", "lake", 5);
    buy("drill-fast", "lake", 10);
    buy("cart", "lake", 4);
    buy("smelter", "lake", 32);
    buy("hq", "surface", 1);
    buy("gen-hydro", "lake", 200);
    const before = computeRates(s, CONTENT).lines.find((l) => l.layer === "lake")!;
    // 全部の段：能力も材料も 125/秒より多い
    buy("crusher", "lake", 40);
    buy("washer", "lake", 50);
    buy("chem-plant", "lake", 70);
    buy("crystallizer", "lake", 130);
    buy("pump", "lake", 50);
    buy("extractor", "magma", 70);
    buy("catalyst-rig", "ruins", 130);
    const r = computeRates(s, CONTENT);
    expect(r.powerEfficiency).toBe(1);
    const after = r.lines.find((l) => l.layer === "lake")!;
    expect(after.process!.mul).toBeCloseTo(5, 12);
    expect(after.ingot).toBeCloseTo(before.ingot, 9);
    expect(after.moneyPerSec / before.moneyPerSec).toBeCloseTo(5, 9);
  });
});
