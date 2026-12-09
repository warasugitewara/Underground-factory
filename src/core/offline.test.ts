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
  it("drops active fevers and adds money to the earned totals", () => {
    const s = withLine();
    s.fever.active = [{ kind: "frenzy", endsAt: 10 * H }];
    const r = applyOffline(s, CONTENT, H);
    expect(s.fever.active).toEqual([]);
    expect(s.earnedAllTime).toBeCloseTo(r.money, 6);
    expect(s.earnedThisRun).toBeCloseTo(r.money, 6);
  });
});
