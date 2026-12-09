import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { accrueCatPoints, canFeed, decayMood, feedCat, runAutoFeeder } from "./cat";
import { newGame } from "./state";

const H = 3_600_000;

describe("cat", () => {
  it("mood falls from 100 to 0 in 6 hours and not below", () => {
    const s = newGame(0);
    decayMood(s, CONTENT, 3 * H);
    expect(s.cat.mood).toBeCloseTo(50);
    decayMood(s, CONTENT, 10 * H);
    expect(s.cat.mood).toBe(0);
  });
  it("feed respects 10 minute cooldown", () => {
    const s = newGame(1_000_000);
    s.cat.mood = 10;
    expect(feedCat(s)).toBe(true);
    expect(s.cat.mood).toBe(50);
    s.now += 599_999;
    expect(canFeed(s)).toBe(false);
    expect(feedCat(s)).toBe(false);
    s.now += 1;
    expect(feedCat(s)).toBe(true);
    s.cat.mood = 90;
    s.now += 600_000;
    feedCat(s);
    expect(s.cat.mood).toBe(100);
  });
  it("happy cat earns 1 point per 2h, sad cat 1 per 6h", () => {
    const s = newGame(0);
    expect(accrueCatPoints(s, CONTENT, 2 * H)).toBe(1);
    s.cat.mood = 0;
    expect(accrueCatPoints(s, CONTENT, 6 * H)).toBe(1);
    expect(s.cat.points).toBe(2);
  });
  it("auto feeder feeds when owned", () => {
    const s = newGame(1_000_000);
    s.cat.mood = 0;
    runAutoFeeder(s, CONTENT);
    expect(s.cat.mood).toBe(0);
    s.machines.push({ id: 1, type: "auto-feeder", layer: "surface", slot: 0 });
    runAutoFeeder(s, CONTENT);
    expect(s.cat.mood).toBe(40);
  });
});
