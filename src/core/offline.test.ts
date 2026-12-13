import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { buyMachine } from "./actions";
import { applyOffline, offlineCapMs } from "./offline";
import { computeRates } from "./rates";
import { newGame } from "./state";
import type { GameState } from "./types";

const H = 3_600_000;

function withLine(): GameState {
  const s = newGame(0);
  s.money = 1e9;
  for (const id of ["drill", "belt"]) buyMachine(s, CONTENT, id, "topsoil");
  buyMachine(s, CONTENT, "ship-depot", "surface");
  buyMachine(s, CONTENT, "digger", "frontier");
  s.money = 0;
  s.fever.nextSpawnAt = 1e12;
  return s;
}

describe("applyOffline", () => {
  it("negative elapsed is treated as zero", () => {
    const s = withLine();
    const r = applyOffline(s, CONTENT, -5000);
    expect(r.appliedMs).toBe(0);
    expect(r.elapsedMs).toBe(0);
    expect(s.money).toBe(0);
    expect(s.now).toBe(0);
  });
  it("caps at 8 hours but advances the clock fully", () => {
    const s = withLine();
    const r = applyOffline(s, CONTENT, 20 * H);
    expect(offlineCapMs(s, CONTENT)).toBe(8 * H);
    expect(r.appliedMs).toBe(8 * H);
    expect(r.elapsedMs).toBe(20 * H);
    expect(s.now).toBe(20 * H);
  });
  it("cat bonus stops mid-offline: money = happy segment * 1.1 rate + rest", () => {
    const s = withLine();
    const happy = computeRates(s, CONTENT).moneyPerSec;
    s.cat.mood = 100;
    const happyMs = ((100 - BALANCE.catBonusThreshold) / BALANCE.catMoodDecayPerHour) * H;
    const total = happyMs + 2 * H;
    s.cat.mood = 29;
    s.cat.mood = 100;
    // sad rate: same state with mood below threshold
    const probe = withLine();
    probe.cat.mood = 0;
    const sad = computeRates(probe, CONTENT).moneyPerSec;
    expect(happy / sad).toBeCloseTo(1.1, 6);
    const r = applyOffline(s, CONTENT, total);
    expect(r.money).toBeCloseTo((happy * happyMs + sad * 2 * H) / 1000, 3);
    expect(s.cat.mood).toBeLessThan(BALANCE.catBonusThreshold);
  });
  it("reports the cat falling asleep", () => {
    const s = withLine();
    const r = applyOffline(s, CONTENT, 8 * H);
    expect(r.catFellAsleep).toBe(true);
    expect(s.cat.mood).toBe(0);
  });
  it("offline digging crosses into the next layer and reports it", () => {
    const s = withLine();
    s.money = 1e9;
    for (let i = 0; i < 20; i++) buyMachine(s, CONTENT, "digger", "frontier");
    const r = applyOffline(s, CONTENT, 1 * H);
    expect(r.newLayers).toContain("bedrock");
    expect(r.meters).toBeGreaterThan(50);
    expect(s.depth).toBeGreaterThan(50);
  });
  it("keeps a still-running fever after the gap and drops expired ones", () => {
    const s = withLine();
    s.now = 50_000;
    s.fever.active = [
      { kind: "frenzy", endsAt: 110_000 },
      { kind: "drillRush", endsAt: 55_000 },
    ];
    applyOffline(s, CONTENT, 6_000); // 56s: frenzy (60s long, ends 110s) survives
    expect(s.fever.active).toEqual([{ kind: "frenzy", endsAt: 110_000 }]);
  });
  it("keeps a still-running stage special after the gap and drops an expired one", () => {
    const s = withLine();
    s.now = 50_000;
    s.fever.specials = [
      { stage: "transport", mul: 2, endsAt: 80_000 },
      { stage: "mine", mul: 3, endsAt: 55_000 },
    ];
    applyOffline(s, CONTENT, 6_000);
    expect(s.fever.specials).toEqual([{ stage: "transport", mul: 2, endsAt: 80_000 }]);
  });
  it("income is steady-rate even while a stage special is active", () => {
    const a = withLine();
    const b = withLine();
    b.fever.specials = [{ stage: "mine", mul: 5, endsAt: 10 * H }];
    expect(applyOffline(b, CONTENT, 1000).money).toBeCloseTo(
      applyOffline(a, CONTENT, 1000).money,
      9,
    );
  });
  it("adds money to the earned totals", () => {
    const s = withLine();
    const r = applyOffline(s, CONTENT, H);
    expect(s.earnedAllTime).toBeCloseTo(r.money, 6);
    expect(s.earnedThisRun).toBeCloseTo(r.money, 6);
  });
  it("income is steady-rate even while a frenzy is active", () => {
    const a = withLine();
    const b = withLine();
    b.fever.active = [{ kind: "frenzy", endsAt: 10 * H }];
    expect(applyOffline(b, CONTENT, 1000).money).toBeCloseTo(
      applyOffline(a, CONTENT, 1000).money,
      9,
    );
  });
  it("digs by digMetersPerSec x sec within one layer (single hardness division)", () => {
    const s = withLine();
    s.depth = 60; // 岩盤
    const hardness = CONTENT.layers.find((l) => l.id === "bedrock")!.hardness;
    s.money = 1e9;
    for (let i = 0; i < 5; i++) buyMachine(s, CONTENT, "digger", "frontier");
    const r = computeRates(s, CONTENT);
    applyOffline(s, CONTENT, 10_000);
    expect(s.depth - 60).toBeCloseTo(r.digMetersPerSec * 10, 6);
    expect(r.digMetersPerSec).toBeCloseTo(r.digPower / hardness, 9);
  });
  it("the cat finds nothing while away; its schedule waits for the player", () => {
    const s = withLine();
    s.cat.mood = 100;
    s.cat.nextFindAt = 60_000;
    const r = applyOffline(s, CONTENT, 2 * H);
    expect(s.money).toBeCloseTo(r.money, 6);
    expect(s.cat.nextFindAt).toBe(60_000 + 2 * H);
  });
  it("an auto feeder keeps feeding while away and its feeds earn cat points", () => {
    const s = withLine();
    s.machines.push({ id: 99, type: "auto-feeder", layer: "surface", slot: 0 });
    s.cat.lastFedAt = 0;
    const r = applyOffline(s, CONTENT, H);
    // 1時間で餌6回（0, 10, …, 50分）＝ 1.5点分 ＋ 機嫌が良いときの時間の分（1/4点）
    expect(r.catPoints).toBe(1);
    expect(s.cat.points).toBe(1);
    expect(s.cat.pointProgress).toBeCloseTo(6 * 0.25 + 0.25 - 1, 9);
    expect(s.cat.lastFedAt).toBe(50 * 60_000);
  });
});

// Ruling BC：留守の記録（プレイと放置の統計）
describe("applyOffline records the time away (Ruling BC)", () => {
  it("starts at zero in a new game", () => {
    expect(newGame(0).stats).toMatchObject({
      awayMs: 0,
      awayLongestMs: 0,
      awayEarned: 0,
      runPlayMs: 0,
      runAwayMs: 0,
    });
  });
  it("adds the real away time (not only the capped part), the longest absence and the money", () => {
    const s = withLine();
    const a = applyOffline(s, CONTENT, 20 * H);
    expect(a.appliedMs).toBe(8 * H);
    expect(s.stats.awayMs).toBe(20 * H);
    expect(s.stats.runAwayMs).toBe(20 * H);
    expect(s.stats.awayLongestMs).toBe(20 * H);
    expect(a.money).toBeGreaterThan(0);
    expect(s.stats.awayEarned).toBe(a.money);
    const b = applyOffline(s, CONTENT, 2 * H);
    expect(s.stats.awayMs).toBe(22 * H);
    expect(s.stats.runAwayMs).toBe(22 * H);
    expect(s.stats.awayLongestMs).toBe(20 * H);
    expect(s.stats.awayEarned).toBeCloseTo(a.money + b.money, 6);
    // 遊んだ時間は増えない
    expect(s.stats.playMs).toBe(0);
    expect(s.stats.runPlayMs).toBe(0);
  });
  it("a negative or broken elapsed adds nothing", () => {
    const s = withLine();
    for (const ms of [-5_000, NaN, Infinity]) applyOffline(s, CONTENT, ms);
    expect(s.stats).toMatchObject({ awayMs: 0, awayLongestMs: 0, awayEarned: 0, runAwayMs: 0 });
  });
});
