// 季節の鉱石（C13）。季節は s.now（実時間）をその端末の暦で読むので、テストでは s.now に好きな日付を入れる。
import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { globalMultiplier } from "./effects";
import { claimFever } from "./fever";
import { Game, seededRng } from "./game";
import { relocate } from "./prestige";
import { ratesFor } from "./rates";
import { activeSeason, findSeasonOre, seasonAt, seasonOreCount } from "./season";
import { newGame } from "./state";
import type { GameState } from "./types";

/** その端末の暦での y年m月d日の昼。 */
const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();
const seasonOn = (y: number, m: number, d: number) => seasonAt(CONTENT, day(y, m, d))?.id ?? null;

function at(time: number, depth: number = BALANCE.season.depth): GameState {
  const s = newGame(time);
  s.depth = depth;
  s.fever.nextSpawnAt = 1e15;
  s.cat.nextFindAt = 1e15;
  return s;
}

describe("seasonAt (by the real date)", () => {
  it.each([
    [2026, 1, 1, "newyear"],
    [2026, 1, 7, "newyear"],
    [2026, 1, 8, null],
    [2026, 7, 19, null],
    [2026, 7, 20, "summer"],
    [2026, 8, 31, "summer"],
    [2026, 9, 1, null],
    [2026, 10, 23, null],
    [2026, 10, 24, "halloween"],
    [2026, 10, 31, "halloween"],
    [2026, 11, 1, null],
    [2026, 12, 14, null],
    [2026, 12, 15, "christmas"],
    [2026, 12, 25, "christmas"],
    [2026, 12, 26, null],
  ] as const)("%i-%i-%i is %s", (y, m, d, id) => {
    expect(seasonOn(y, m, d)).toBe(id);
  });
  it("a season that wraps the year end works too", () => {
    const c = {
      ...CONTENT,
      seasons: [{ ...CONTENT.seasons[0]!, id: "winter", from: [12, 28], to: [1, 3] }],
    } as typeof CONTENT;
    expect(seasonAt(c, day(2026, 12, 31))?.id).toBe("winter");
    expect(seasonAt(c, day(2027, 1, 3))?.id).toBe("winter");
    expect(seasonAt(c, day(2027, 1, 4))).toBeNull();
    expect(seasonAt(c, Number.NaN)).toBeNull();
  });
  it("needs the depth to begin", () => {
    expect(activeSeason(at(day(2026, 10, 31), BALANCE.season.depth - 1), CONTENT)).toBeNull();
    expect(activeSeason(at(day(2026, 10, 31)), CONTENT)?.id).toBe("halloween");
  });
});

describe("finding season ores", () => {
  it("finds one ore every oreEvery claims, in order, and stops at five", () => {
    const s = at(day(2026, 10, 31));
    const found: (string | null)[] = [];
    for (let i = 0; i < BALANCE.season.oreEvery * 6; i++) found.push(findSeasonOre(s, CONTENT));
    const hits = found.filter((x) => x !== null);
    expect(hits).toEqual(CONTENT.seasons.find((x) => x.id === "halloween")!.ores);
    expect(found[BALANCE.season.oreEvery - 1]).toBe("halloween-1");
    expect(found.slice(0, BALANCE.season.oreEvery - 1)).toEqual([null, null]);
    expect(seasonOreCount(s, CONTENT)).toBe(5);
  });
  it("finds nothing outside a season", () => {
    const s = at(day(2026, 11, 5));
    for (let i = 0; i < 10; i++) expect(findSeasonOre(s, CONTENT)).toBeNull();
    expect(s.seasons).toEqual({ found: [], progress: 0 });
  });
  it("a fever claim during the season reports the ore it found", () => {
    const s = at(day(2026, 12, 20));
    const claims = [];
    for (let i = 0; i < BALANCE.season.oreEvery; i++) {
      s.fever.spot = { layer: "topsoil", u: 0.5, v: 0.5, expiresAt: s.now + 10_000 };
      claims.push(claimFever(s, CONTENT, () => 0.5));
    }
    expect(claims.map((c) => c?.seasonOre ?? null)).toEqual([null, null, "christmas-1"]);
    // 見つけなかった鉱脈の結果には欄そのものが無い（いままでどおりの形）
    expect("seasonOre" in claims[0]!).toBe(false);
  });
  it("the Game tells when an ore was found", () => {
    const s = at(day(2026, 8, 1));
    s.seasons.progress = BALANCE.season.oreEvery - 1;
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(1) });
    const got: unknown[] = [];
    g.on("seasonOre", (id) => got.push(id));
    s.fever.spot = { layer: "topsoil", u: 0.5, v: 0.5, expiresAt: s.now + 10_000 };
    g.claimFever();
    expect(got).toEqual(["summer-1"]);
  });
});

describe("the season ore bonus", () => {
  it("adds oreBonus to global production per ore found, and the rates memo sees it", () => {
    const s = at(day(2026, 11, 5));
    s.machines.push({ id: 1, type: "drill", layer: "topsoil", slot: 0 });
    s.machines.push({ id: 2, type: "ship-depot", layer: "surface", slot: 0 });
    s.machines.push({ id: 3, type: "belt", layer: "topsoil", slot: 1 });
    s.nextMachineId = 4;
    const base = globalMultiplier(s, CONTENT);
    const money = ratesFor(s, CONTENT).moneyPerSec;
    s.seasons.found.push("newyear-1", "summer-2", "halloween-3");
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base * (1 + 3 * BALANCE.season.oreBonus), 12);
    expect(ratesFor(s, CONTENT).moneyPerSec).toBeCloseTo(
      money * (1 + 3 * BALANCE.season.oreBonus),
      9,
    );
  });
  it("ignores ids that are not in the content", () => {
    const s = at(day(2026, 11, 5));
    s.seasons.found.push("gone-1");
    expect(seasonOreCount(s, CONTENT)).toBe(0);
  });
  it("keeps the ores (and their bonus) through a relocation", () => {
    const s = at(day(2026, 11, 5));
    s.seasons = { found: ["newyear-1", "newyear-2"], progress: 1 };
    s.earnedThisRun = s.earnedAllTime = 1e15;
    expect(relocate(s)).toBeGreaterThan(0);
    expect(s.seasons).toEqual({ found: ["newyear-1", "newyear-2"], progress: 1 });
    expect(seasonOreCount(s, CONTENT)).toBe(2);
  });
});
