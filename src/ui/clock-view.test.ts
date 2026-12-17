import { describe, it, expect } from "vite-plus/test";
import { t } from "../content";
import { GAME_HOUR_MS } from "../core/daytime";
import { newGame } from "../core/state";
import { clockView } from "./hud-view";

describe("clock above the map controls", () => {
  it("shows the day and the time of a new game", () => {
    expect(clockView(newGame(0))).toEqual({ day: 1, time: "07:00", period: "morning" });
  });

  it("moves on with play and time away", () => {
    const s = newGame(0);
    s.stats.playMs = 14 * GAME_HOUR_MS + 5 * 1000;
    s.stats.awayMs = 24 * GAME_HOUR_MS;
    // 7:00 + 14 時間 5 分 + 1 日 = 2 日目の 21:05
    expect(clockView(s)).toEqual({ day: 2, time: "21:05", period: "night" });
  });

  it("has words for every time of day", () => {
    for (const p of ["morning", "day", "evening", "night"]) {
      const key = `ui.clock.period.${p}`;
      expect(t(key)).not.toBe(key);
    }
    expect(t("ui.clock.day", { n: 3 })).toBe("3日目");
    expect(t("ui.welcome.days", { n: 2, day: "3日目", period: "夜" })).toBe(
      "地上では 2日すぎて、いまは3日目の夜です。",
    );
  });
});
