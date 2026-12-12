import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { buyMachine } from "./actions";
import { blueprintsFor, pendingBlueprints, relocate } from "./prestige";
import { newGame } from "./state";

describe("prestige", () => {
  it("blueprintsFor uses the cube root of earned / blueprintDivisor", () => {
    const K = BALANCE.blueprintDivisor;
    expect(blueprintsFor(K)).toBe(1);
    expect(blueprintsFor(8 * K)).toBe(2);
    expect(blueprintsFor(0.999 * K)).toBe(0);
  });
  it("relocate keeps cat, machine levels, achievements and blueprints", () => {
    const s = newGame(1000);
    s.money = 1e5;
    buyMachine(s, CONTENT, "drill", "topsoil");
    s.depth = 80;
    s.upgrades = ["x"];
    s.earnedThisRun = 8 * BALANCE.blueprintDivisor;
    s.earnedAllTime = 8 * BALANCE.blueprintDivisor;
    s.machineLevels = { drill: 3 };
    s.cat = {
      mood: 12,
      points: 7,
      pointProgress: 0.5,
      lastFedAt: 500,
      upgrades: ["c"],
      nextFindAt: 2000,
    };
    s.achievements = ["a"];
    s.blueprints = { total: 1, unspent: 1, upgrades: ["b"] };
    s.fever.active = [{ kind: "frenzy", endsAt: 5000 }];
    expect(pendingBlueprints(s)).toBe(1);
    expect(relocate(s)).toBe(1);
    expect(s.money).toBe(0);
    expect(s.earnedThisRun).toBe(0);
    expect(s.depth).toBe(0);
    expect(s.machines).toEqual([]);
    expect(s.nextMachineId).toBe(1);
    expect(s.upgrades).toEqual([]);
    expect(s.fever.active).toEqual([]);
    expect(s.fever.spot).toBeNull();
    expect(s.earnedAllTime).toBe(8 * BALANCE.blueprintDivisor);
    expect(s.machineLevels).toEqual({ drill: 3 });
    expect(s.cat.points).toBe(7);
    expect(s.cat.mood).toBe(12);
    expect(s.cat.upgrades).toEqual(["c"]);
    expect(s.achievements).toEqual(["a"]);
    expect(s.blueprints).toEqual({ total: 2, unspent: 2, upgrades: ["b"] });
    expect(s.stats.relocations).toBe(1);
    expect(pendingBlueprints(s)).toBe(0);
  });
  it("relocate resets only this run's play and away time (Ruling BC)", () => {
    const s = newGame(0);
    s.earnedAllTime = BALANCE.blueprintDivisor;
    s.stats = {
      clicks: 40,
      relocations: 0,
      feversClaimed: 3,
      playMs: 5_000,
      awayMs: 7_000,
      awayLongestMs: 6_000,
      awayEarned: 123,
      runPlayMs: 4_000,
      runAwayMs: 2_000,
    };
    expect(relocate(s)).toBe(1);
    expect(s.stats).toEqual({
      clicks: 40,
      relocations: 1,
      feversClaimed: 3,
      playMs: 5_000,
      awayMs: 7_000,
      awayLongestMs: 6_000,
      awayEarned: 123,
      runPlayMs: 0,
      runAwayMs: 0,
    });
  });
  it("relocate with nothing pending changes nothing", () => {
    const s = newGame(0);
    s.money = 50;
    s.depth = 10;
    const before = JSON.stringify(s);
    expect(relocate(s)).toBe(0);
    expect(JSON.stringify(s)).toBe(before);
  });
});
