import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT, t } from "../content";
import { newGame } from "../core/state";
import { achievementList, achievementPct } from "./achievement-list";

const c = CONTENT;
/** はじめて遊ぶ人に見せる実績（エンドコンテンツの requires のあるものは、そろうまで出さない）。 */
const firstRun = c.achievements.filter((a) => !a.requires);
const row = (list: ReturnType<typeof achievementList>, id: string) =>
  list.rows.find((r) => r.id === id)!;

describe("achievementList", () => {
  it("lists every first-run achievement in content order, with name and condition", () => {
    const list = achievementList(newGame(0), c);
    expect(list.rows.map((r) => r.id)).toEqual(firstRun.map((a) => a.id));
    for (const [i, a] of firstRun.entries()) {
      expect(list.rows[i]!.name).toBe(t(a.nameKey));
      expect(list.rows[i]!.desc).toBe(t(a.descKey));
      expect(list.rows[i]!.done).toBe(false);
    }
    expect(list.total).toBe(firstRun.length);
    expect(list.done).toBe(0);
  });

  it("header says how many, what each one gives, and the bonus now", () => {
    const s = newGame(0);
    s.achievements = ["earn-1k", "depth-50", "clicks-1"];
    const list = achievementList(s, c);
    expect(list.done).toBe(3);
    expect(list.header).toBe(
      t("ui.ach.header", {
        n: 3,
        total: firstRun.length,
        each: BALANCE.achievementBonus * 100,
        pct: 3,
        milk: 12,
      }),
    );
    expect(list.header).toBe(
      "実績 3/" + firstRun.length + "・1つにつき全体の生産 +1%（いま +3%）・猫のミルク 12%",
    );
    expect(list.header).toContain(`3/${firstRun.length}`);
    expect(list.header).toContain("+1%");
    expect(list.header).toContain("+3%");
    expect(row(list, "earn-1k").done).toBe(true);
    expect(row(list, "earn-1m").done).toBe(false);
  });

  it("header shows the cat's milk: 4% per achievement, 36 → 144%", () => {
    const s = newGame(0);
    expect(achievementList(s, c).header).toBe(
      `実績 0/${firstRun.length}・1つにつき全体の生産 +1%（いま +0%）・猫のミルク 0%`,
    );
    s.achievements = Array.from({ length: 36 }, (_, i) => `a${i}`);
    expect(achievementList(s, c).header).toContain("・猫のミルク 144%");
  });

  it("shows progress toward goals that are not done yet", () => {
    const s = newGame(0);
    for (let i = 0; i < 12; i++)
      s.machines.push({ id: i, type: "drill", layer: "topsoil", slot: i });
    s.depth = 123.7;
    s.earnedAllTime = 12_345;
    s.stats.clicks = 1_234;
    s.stats.playMs = 1_800_000;
    s.oreMinedAllTime = 2_000_000;
    s.achievements = ["machines-1", "machines-10"];
    const list = achievementList(s, c);
    expect(row(list, "machines-50").progress).toBe("12/50台");
    expect(row(list, "machines-100").progress).toBe("12/100台");
    expect(row(list, "depth-150").progress).toBe("123/150 m");
    expect(row(list, "earn-1m").progress).toBe("1.23万/100万 G");
    expect(row(list, "clicks-10000").progress).toBe("1,234/1万回");
    expect(row(list, "play-1h").progress).toBe("0.5/1時間");
    expect(row(list, "play-24h").progress).toBe("0.5/24時間");
  });

  it("no progress once done, for one-off goals, or for goals of one", () => {
    const s = newGame(0);
    s.machines.push({ id: 1, type: "drill", layer: "topsoil", slot: 0 });
    s.achievements = ["machines-1"];
    const list = achievementList(s, c);
    expect(row(list, "machines-1").progress).toBeNull();
    expect(row(list, "clicks-1").progress).toBeNull();
    expect(row(list, "cat-fed").progress).toBeNull();
  });

  it("progress never reads past the goal (a goal met but not yet checked)", () => {
    const s = newGame(0);
    s.depth = 400;
    expect(achievementList(s, c).rows.find((r) => r.id === "depth-300")!.progress).toBe(
      "300/300 m",
    );
  });
});

describe("achievementPct", () => {
  it("follows BALANCE.achievementBonus", () => {
    expect(achievementPct(0)).toBe(0);
    expect(achievementPct(3)).toBe(Math.round(BALANCE.achievementBonus * 100 * 3));
  });
});

describe("achievement goals", () => {
  it("each goal agrees with its check", () => {
    const s = newGame(0);
    for (const a of c.achievements) {
      if (!a.goal) continue;
      s.earnedAllTime = s.depth = s.oreMinedAllTime = s.stats.playMs = 0;
      expect(a.check(s, CONTENT), a.id).toBe(a.goal.value(s) >= a.goal.need);
    }
    s.earnedAllTime = 1e12;
    s.depth = 2000;
    s.oreMinedAllTime = 1e6;
    s.stats.playMs = 86_400_000;
    for (const a of c.achievements) {
      if (a.goal) expect(a.check(s, CONTENT), a.id).toBe(a.goal.value(s) >= a.goal.need);
    }
  });
});
