import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import {
  accrueCatPoints,
  canFeed,
  decayMood,
  feedCat,
  feedsToNextPoint,
  runAutoFeeder,
  updateCatFind,
} from "./cat";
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
    expect(feedCat(s, CONTENT)).toBe(true);
    expect(s.cat.mood).toBe(50);
    s.now += 599_999;
    expect(canFeed(s)).toBe(false);
    expect(feedCat(s, CONTENT)).toBe(false);
    s.now += 1;
    expect(feedCat(s, CONTENT)).toBe(true);
    s.cat.mood = 90;
    s.now += 600_000;
    feedCat(s, CONTENT);
    expect(s.cat.mood).toBe(100);
  });
  it("happy cat earns 1 point per 4h, sad cat 1 per 12h (exact boundaries award)", () => {
    const s = newGame(0);
    expect(BALANCE.catPointHoursHappy).toBe(4);
    expect(BALANCE.catPointHoursSad).toBe(12);
    expect(accrueCatPoints(s, CONTENT, 4 * H)).toBe(1);
    s.cat.mood = 0;
    expect(accrueCatPoints(s, CONTENT, 12 * H)).toBe(1);
    expect(s.cat.points).toBe(2);
  });
  it("awards a point when accumulated small steps reach exactly one (float tolerance)", () => {
    const s = newGame(0);
    let got = 0;
    // 100ms刻みで4時間：浮動小数の足し算で 0.99999… になっても1点になる
    for (let i = 0; i < (4 * H) / 100; i++) got += accrueCatPoints(s, CONTENT, 100);
    expect(got).toBe(1);
    expect(s.cat.points).toBe(1);
  });
  it("each successful feed adds point progress; four feeds make a point", () => {
    const s = newGame(1_000_000);
    expect(BALANCE.catFeedPointProgress).toBe(0.25);
    const gained: number[] = [];
    for (let i = 0; i < 4; i++) {
      const before = s.cat.points;
      expect(feedCat(s, CONTENT)).toBe(true);
      gained.push(s.cat.points - before);
      expect(feedCat(s, CONTENT)).toBe(false); // クールダウン中は進まない
      s.now += BALANCE.catFeedCooldownMs;
    }
    expect(gained).toEqual([0, 0, 0, 1]);
    expect(s.cat.pointProgress).toBeCloseTo(0, 9);
    expect(feedsToNextPoint(s, CONTENT)).toBe(4);
    feedCat(s, CONTENT);
    expect(feedsToNextPoint(s, CONTENT)).toBe(3);
  });
  it("auto feeder feeds when owned", () => {
    const s = newGame(1_000_000);
    s.cat.mood = 0;
    runAutoFeeder(s, CONTENT);
    expect(s.cat.mood).toBe(0);
    s.machines.push({ id: 1, type: "auto-feeder", layer: "surface", slot: 0 });
    runAutoFeeder(s, CONTENT);
    expect(s.cat.mood).toBe(40);
    expect(s.cat.pointProgress).toBeCloseTo(BALANCE.catFeedPointProgress, 9);
  });
  it("a happy cat brings money = max(10, income x 60s) at its scheduled time", () => {
    const s = newGame(0);
    s.cat.nextFindAt = 1000;
    s.now = 999;
    expect(updateCatFind(s, 50, () => 0.5)).toBe(0);
    s.now = 1000;
    expect(updateCatFind(s, 50, () => 0.5)).toBe(3000);
    expect(s.money).toBe(3000);
    expect(s.earnedThisRun).toBe(3000);
    expect(s.earnedAllTime).toBe(3000);
    const [lo, hi] = BALANCE.catFindIntervalMs;
    expect(lo).toBe(20 * 60_000);
    expect(hi).toBe(40 * 60_000);
    expect(s.cat.nextFindAt).toBe(1000 + lo + 0.5 * (hi - lo));
    s.now = s.cat.nextFindAt;
    expect(updateCatFind(s, 0, () => 0)).toBe(10); // 収入が無くても最低10G
    expect(s.cat.nextFindAt).toBe(s.now + lo);
  });
  it("a sulking cat finds nothing and tries again later", () => {
    const s = newGame(0);
    s.cat.mood = 0;
    s.cat.nextFindAt = 0;
    s.now = 5000;
    expect(updateCatFind(s, 1e6, () => 1)).toBe(0);
    expect(s.money).toBe(0);
    expect(s.cat.nextFindAt).toBe(5000 + BALANCE.catFindIntervalMs[1]);
  });
  it("new games schedule the first find 20-40 minutes ahead", () => {
    const s = newGame(1234);
    expect(s.cat.nextFindAt - 1234).toBeGreaterThanOrEqual(BALANCE.catFindIntervalMs[0]);
    expect(s.cat.nextFindAt - 1234).toBeLessThanOrEqual(BALANCE.catFindIntervalMs[1]);
  });
});
