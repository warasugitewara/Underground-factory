import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import {
  DAY_MS,
  GAME_HOUR_MS,
  START_HOUR,
  clockAt,
  clockOf,
  formatClock,
  moonAt,
  periodOf,
  skyAt,
  sunAt,
  worldMs,
} from "./daytime";
import { Game } from "./game";
import { newGame } from "./state";

describe("daytime clock", () => {
  it("a day is 24 minutes and one game hour is one real minute", () => {
    expect(DAY_MS).toBe(24 * 60_000);
    expect(GAME_HOUR_MS).toBe(60_000);
  });

  it("a new game starts on day 1 in the morning", () => {
    const c = clockOf(newGame(0));
    expect(c.day).toBe(1);
    expect(c.hour).toBe(START_HOUR);
    expect(c.minute).toBe(0);
    expect(c.period).toBe("morning");
    expect(formatClock(c)).toBe("07:00");
  });

  it("the date turns over at midnight", () => {
    const toMidnight = (24 - START_HOUR) * GAME_HOUR_MS;
    expect(clockAt(toMidnight - 1).day).toBe(1);
    expect(formatClock(clockAt(toMidnight - 1))).toBe("23:59");
    expect(clockAt(toMidnight).day).toBe(2);
    expect(formatClock(clockAt(toMidnight))).toBe("00:00");
    expect(clockAt(toMidnight + DAY_MS * 3).day).toBe(5);
  });

  it("counts both play time and time away", () => {
    const s = newGame(0);
    s.stats.playMs = 5 * GAME_HOUR_MS;
    s.stats.awayMs = 30 * GAME_HOUR_MS;
    expect(worldMs(s)).toBe(35 * GAME_HOUR_MS);
    const c = clockOf(s);
    // 7 時 + 35 時間 = 2 日目の 18 時
    expect(c.day).toBe(2);
    expect(c.hour).toBe(18);
    expect(c.period).toBe("evening");
  });

  it("broken or missing numbers fall back to the start", () => {
    expect(clockAt(Number.NaN).day).toBe(1);
    expect(clockAt(-5).hour).toBe(START_HOUR);
    const s = newGame(0);
    s.stats.awayMs = Number.POSITIVE_INFINITY;
    expect(worldMs(s)).toBe(0);
  });

  it("stays well-formed for very long saves", () => {
    const c = clockAt(DAY_MS * 1e6 + 12.5 * GAME_HOUR_MS);
    expect(c.day).toBeGreaterThan(1e6);
    expect(c.hour).toBeGreaterThanOrEqual(0);
    expect(c.hour).toBeLessThan(24);
    expect(c.minute).toBeLessThan(60);
  });

  it("ticking the game moves the clock", () => {
    const g = new Game({ state: newGame(0), content: CONTENT });
    const before = clockOf(g.state);
    g.advance(g.state.now + 90_000);
    const after = clockOf(g.state);
    expect(after.hour * 60 + after.minute).toBeGreaterThan(before.hour * 60 + before.minute);
  });
});

describe("periods and sky", () => {
  it("names the time of day", () => {
    expect(periodOf(4.9)).toBe("night");
    expect(periodOf(5)).toBe("morning");
    expect(periodOf(12)).toBe("day");
    expect(periodOf(17)).toBe("evening");
    expect(periodOf(19)).toBe("night");
    expect(periodOf(0)).toBe("night");
  });

  it("is dark at night, bright at noon, and glows at dawn and dusk", () => {
    expect(skyAt(0)).toEqual({ day: 0, glow: 0 });
    expect(skyAt(12)).toEqual({ day: 1, glow: 0 });
    expect(skyAt(6).glow).toBe(1);
    expect(skyAt(18).glow).toBe(1);
    expect(skyAt(6).day).toBeCloseTo(0.5);
    expect(skyAt(18).day).toBeCloseTo(0.5);
    for (let h = 0; h < 24; h += 0.25) {
      const l = skyAt(h);
      expect(l.day).toBeGreaterThanOrEqual(0);
      expect(l.day).toBeLessThanOrEqual(1);
      expect(l.glow).toBeGreaterThanOrEqual(0);
      expect(l.glow).toBeLessThanOrEqual(1);
    }
  });

  it("changes smoothly (no jumps between minutes)", () => {
    for (let m = 0; m < 24 * 60; m++) {
      const a = skyAt(m / 60);
      const b = skyAt((m + 1) / 60);
      expect(Math.abs(a.day - b.day)).toBeLessThan(0.02);
      expect(Math.abs(a.glow - b.glow)).toBeLessThan(0.03);
    }
  });

  it("the sun crosses the sky by day and the moon by night", () => {
    expect(sunAt(12)).toMatchObject({ visible: true, alt: 1 });
    expect(sunAt(12).p).toBeCloseTo(0.5);
    expect(sunAt(0).visible).toBe(false);
    expect(sunAt(6.1).p).toBeLessThan(0.05);
    expect(sunAt(17.9).p).toBeGreaterThan(0.95);
    expect(moonAt(0)).toMatchObject({ visible: true, alt: 1 });
    expect(moonAt(12).visible).toBe(false);
  });
});
