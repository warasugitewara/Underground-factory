import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { collectEffects, globalMultiplier } from "./effects";
import { claimFever, updateFever } from "./fever";
import { newGame } from "./state";

const rngOf = (v: number) => () => v;

describe("fever", () => {
  it("spawns at nextSpawnAt, expires after 15s, next spawn within 180-480s", () => {
    const s = newGame(0);
    s.fever.nextSpawnAt = 1000;
    s.now = 999;
    expect(updateFever(s, CONTENT, rngOf(0.5))).toBeNull();
    s.now = 1000;
    expect(updateFever(s, CONTENT, rngOf(0.5))).toBe("spawned");
    expect(s.fever.spot!.expiresAt).toBe(16_000);
    expect(s.fever.nextSpawnAt).toBe(1000 + 180_000 + 0.5 * 300_000);
    s.now = 15_999;
    expect(updateFever(s, CONTENT, rngOf(0.5))).toBeNull();
    s.now = 16_000;
    expect(updateFever(s, CONTENT, rngOf(0.5))).toBe("expired");
    expect(s.fever.spot).toBeNull();
    const d = s.fever.nextSpawnAt - 1000;
    expect(d).toBeGreaterThanOrEqual(180_000);
    expect(d).toBeLessThanOrEqual(480_000);
  });
  it("claim without spot returns null", () => {
    expect(claimFever(newGame(0), CONTENT, rngOf(0))).toBeNull();
  });
  it("claiming frenzy multiplies money gain by 7 for 60s", () => {
    const s = newGame(0);
    const base = globalMultiplier(s, CONTENT);
    s.fever.spot = { layer: "topsoil", u: 0, v: 0, expiresAt: 15_000 };
    expect(claimFever(s, CONTENT, rngOf(0.1))).toBe("frenzy");
    expect(s.stats.feversClaimed).toBe(1);
    expect(s.fever.spot).toBeNull();
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base * 7);
    s.now = 59_999;
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base * 7);
    s.now = 60_000;
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base);
    updateFever(s, CONTENT, rngOf(0.5));
    expect(s.fever.active).toEqual([]);
    expect(collectEffects(s, CONTENT)).toBeTruthy();
  });
  it("drillRush lasts 15s; lucky gives money capped", () => {
    const s = newGame(0);
    s.fever.spot = { layer: "topsoil", u: 0, v: 0, expiresAt: 15_000 };
    expect(claimFever(s, CONTENT, rngOf(0.6))).toBe("drillRush");
    expect(s.fever.active[0]!.endsAt).toBe(15_000);
    s.money = 1000;
    s.fever.spot = { layer: "topsoil", u: 0, v: 0, expiresAt: 15_000 };
    expect(claimFever(s, CONTENT, rngOf(0.9))).toBe("lucky");
    expect(s.money).toBe(1000); // moneyPerSec 0 -> cap 0
  });
});
