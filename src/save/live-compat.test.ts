import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { Game, seededRng } from "../core/game";
import { newCity, newCraft, newHouse, newWorms } from "../core/state";
import type { GameState } from "../core/types";
import liveSaves from "./__fixtures__/bf4feb4-saves.json";
import { decode, encode } from "./serialize";
import { LocalSaveStore, MAIN_SAVE_KEY } from "./storage";

/**
 * 公開中のページ（feat/v1 bf4feb4、2026-12-12 に gh-pages へ出した版）が書いたセーブ。
 * text はそのページの LocalSaveStore が localStorage に書いた文字列、state はそのページで読み直した中身
 * （まっさら・少し遊んだ・ボットで8時間・鉱石処理の2周目、それぞれ長い形と短い形）。
 */
const LIVE = liveSaves as unknown as Record<string, { text: string; state: GameState }>;

function memory(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v) };
}

describe("saves written by the live page (bf4feb4)", () => {
  it.each(Object.keys(LIVE))("%s loads from the same key with nothing lost", (name) => {
    const { text, state } = LIVE[name]!;
    const got = new LocalSaveStore(memory({ [MAIN_SAVE_KEY]: text })).load();
    expect(got).not.toBeNull();
    const { worms, seasons, craft, city, house, stats, ...rest } = got!;
    const { awayMs, awayLongestMs, awayEarned, runPlayMs, runAwayMs, ...oldStats } = stats;
    expect(JSON.parse(JSON.stringify({ ...rest, stats: oldStats }))).toEqual(state);
    // あとで足した欄は、まだ使っていない状態で始まる（放置の記録は 0 から数える：Ruling BC）
    expect([awayMs, awayLongestMs, awayEarned, runPlayMs, runAwayMs]).toEqual([0, 0, 0, 0, 0]);
    expect(worms).toEqual(newWorms(state.now));
    expect(seasons).toEqual({ found: [], progress: 0 });
    expect(craft).toEqual(newCraft());
    expect(city).toEqual(newCity());
    expect(house).toEqual(newHouse());
  });

  it.each(Object.keys(LIVE))("%s keeps running and writes a save that reads back", (name) => {
    const store = new LocalSaveStore(memory({ [MAIN_SAVE_KEY]: LIVE[name]!.text }));
    const g = new Game({ content: CONTENT, state: store.load()!, rng: seededRng(3) });
    expect(() => g.advance(g.state.now + 10_000)).not.toThrow();
    const out = encode(g.state, g.state.now, "tab");
    store.save(out);
    const back = decode(out);
    expect(back.ok && back.state.machines).toEqual(g.state.machines);
  });
});
