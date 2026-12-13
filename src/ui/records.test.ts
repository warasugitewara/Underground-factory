import { describe, it, expect } from "vite-plus/test";
import { t } from "../content";
import { formatJa } from "../core/numbers";
import { newGame } from "../core/state";
import { recordList, recordTime } from "./records";

const MIN = 60_000;
const HOUR = 60 * MIN;

describe("recordTime (Ruling BC)", () => {
  it("shows hours and minutes from an hour, only minutes below, minutes rounded down", () => {
    expect(recordTime(HOUR)).toBe("1時間0分");
    expect(recordTime(3 * HOUR + 5 * MIN + 59_999)).toBe("3時間5分");
    expect(recordTime(HOUR - 1)).toBe("59分");
    expect(recordTime(5 * MIN)).toBe("5分");
    expect(recordTime(MIN)).toBe("1分");
    expect(recordTime(250 * HOUR + 59 * MIN)).toBe("250時間59分");
  });
  it("under one minute (and nothing, or a broken value) is 「1分未満」", () => {
    for (const ms of [0, 1, 59_999, -5, NaN, Infinity])
      expect(recordTime(ms), String(ms)).toBe("1分未満");
  });
});

describe("recordList (Ruling BC)", () => {
  it("lists play, away, money earned away, the longest absence and this run's times, in that order", () => {
    const s = newGame(0);
    Object.assign(s.stats, {
      playMs: 26 * HOUR + 3 * MIN,
      awayMs: 70 * HOUR,
      awayEarned: 1_234_567,
      awayLongestMs: 9 * HOUR + 30 * MIN,
      runPlayMs: 30_000,
      runAwayMs: 8 * HOUR,
    });
    expect(recordList(s)).toEqual({
      title: "記録",
      rows: [
        { id: "play", label: "プレイ時間", value: "26時間3分" },
        { id: "away", label: "放置時間", value: "70時間0分" },
        {
          id: "awayEarned",
          label: "放置中の稼ぎ",
          value: t("ui.moneyValue", { n: formatJa(1_234_567) }),
        },
        { id: "awayLongest", label: "いちばん長い放置", value: "9時間30分" },
        { id: "runPlay", label: "この移転のプレイ時間", value: "1分未満" },
        { id: "runAway", label: "この移転の放置時間", value: "8時間0分" },
      ],
    });
    expect(recordList(s).rows[2]!.value).toBe("123万 G");
  });
  it("a new game shows zeros", () => {
    const rows = recordList(newGame(0)).rows;
    expect(rows.map((r) => r.value)).toEqual([
      "1分未満",
      "1分未満",
      "0 G",
      "1分未満",
      "1分未満",
      "1分未満",
    ]);
  });
});
