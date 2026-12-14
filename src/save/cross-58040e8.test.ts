import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { Game, seededRng } from "../core/game";
import { newCity, newHouse } from "../core/state";
import type { GameState } from "../core/types";
import saves from "./__fixtures__/58040e8-saves.json";
import { decode as decode58040e8 } from "./__fixtures__/58040e8-serialize";
import { decode, encode } from "./serialize";
import { LocalSaveStore, MAIN_SAVE_KEY } from "./storage";

/**
 * ほかのセッションのブランチ（claude/project-thread-ha5m30 の 58040e8。2834c56 として gh-pages に出した版）
 * とのセーブの行き来。
 * - 58040e8-saves.json：58040e8 の encode（そのページの serialize.ts をそのまま動かした）が、ワーム・季節の鉱石・
 *   工房を使っている状態から書いた文字列（長い形と短い形）。state はそのページで読み直した中身。
 * - 58040e8-serialize.ts：そのページの読み込み（写し）。この版の書いたセーブを読ませる。
 */
const SAVES = saves as unknown as Record<string, { text: string; state: GameState }>;
const json = (x: unknown) => JSON.parse(JSON.stringify(x));
const NEW_STATS = ["awayMs", "awayLongestMs", "awayEarned", "runPlayMs", "runAwayMs"] as const;

function memory(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v) };
}

function load(text: string): GameState {
  const got = new LocalSaveStore(memory({ [MAIN_SAVE_KEY]: text })).load();
  expect(got).not.toBeNull();
  return got!;
}

describe("saves written by the 58040e8 page (worms, seasons, craft)", () => {
  it.each(Object.keys(SAVES))("%s loads here with worms, seasons and craft intact", (name) => {
    const { text, state } = SAVES[name]!;
    const got = load(text);
    expect(got.worms.list.length).toBeGreaterThan(0);
    expect(got.seasons.found.length).toBeGreaterThan(0);
    expect(got.craft.level).toBeGreaterThan(0);
    expect(json(got.worms)).toEqual(state.worms);
    expect(json(got.seasons)).toEqual(state.seasons);
    expect(json(got.craft)).toEqual(state.craft);
    // ほかの欄もそのまま。この版で足した放置の記録だけ 0 から始まる（工場都市も空から）
    const { stats, city, house, ...rest } = json(got);
    const { stats: theirStats, ...theirRest } = json(state);
    expect(rest).toEqual(theirRest);
    // 工場都市（Ruling AW）はこの版で足した欄なので、まだ何も建てていない状態から
    expect(city).toEqual(newCity());
    // 家の中もこの版で足した欄なので、家具なし・茶トラから
    expect(house).toEqual(newHouse());
    expect(stats).toEqual({ ...theirStats, ...Object.fromEntries(NEW_STATS.map((k) => [k, 0])) });
  });
});

describe("a save written here is read by the 58040e8 page without loss", () => {
  it.each(Object.keys(SAVES))("%s, played here with records, reads back there", (name) => {
    const g = new Game({ content: CONTENT, state: load(SAVES[name]!.text), rng: seededRng(5) });
    g.advance(g.state.now + 30_000);
    Object.assign(g.state.stats, {
      awayMs: 7_200_000,
      awayLongestMs: 5_400_000,
      awayEarned: 4_321.5,
      runPlayMs: 600_000,
      runAwayMs: 1_800_000,
    });
    const text = encode(g.state, g.state.now, "tab");
    const here = decode(text);
    const there = decode58040e8(text);
    expect(here.ok && there.ok).toBe(true);
    if (!here.ok || !there.ok) return;
    // 58040e8 は知らない記録の欄も落とさず持つ（withDefaults は stats に触らず、isGameState は古い4つだけ見る）
    expect(json(there.state)).toEqual(json(here.state));
    expect(there.state.stats).toMatchObject({ awayMs: 7_200_000, runAwayMs: 1_800_000 });
    expect(there.state.worms.nest).toBe(true);
    expect(there.state.craft.level).toBeGreaterThan(0);
  });
});
