import { describe, expect, it } from "vite-plus/test";
import { earn } from "./money";
import { newGame } from "./state";

describe("earn", () => {
  it("adds the gain to the money and to both totals", () => {
    const s = newGame(0);
    s.money = 5;
    s.earnedThisRun = 100;
    s.earnedAllTime = 1_000;
    earn(s, 2.5);
    expect([s.money, s.earnedThisRun, s.earnedAllTime]).toEqual([7.5, 102.5, 1_002.5]);
  });
});
