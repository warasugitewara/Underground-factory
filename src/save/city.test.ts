import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { city as CITY } from "../content/city";
import { relocate } from "../core/prestige";
import { newCity, newGame } from "../core/state";
import type { GameState } from "../core/types";
import { relocate as relocate4295fe2 } from "./__fixtures__/4295fe2-prestige";
import { decode as decode4295fe2, encode as encode4295fe2 } from "./__fixtures__/4295fe2-serialize";
import { decode as decode58040e8 } from "./__fixtures__/58040e8-serialize";
import { decode as decodeEb07498 } from "./__fixtures__/eb07498-serialize";
import { decode as decodeV1 } from "./__fixtures__/v1-decoder";
import { cityFromSave } from "./city";
import { decode, encode } from "./serialize";

/**
 * 工場都市（Ruling AW）のセーブ。版は上げずに、いちばん上の欄 city に置く（案 a）。
 * これまで公開したページ（写しは __fixtures__）が、この版の書いたセーブを読んでも、
 * 移転しても、書き直しても、都市の進みが消えないことを確かめる。
 */
const json = (x: unknown) => JSON.parse(JSON.stringify(x));

/** 2回目の工場で、都市を2段階建てて3段階目に注ぎ込んでいる途中。まだ移転できるだけ稼いでいる。 */
function midCity(): GameState {
  const s = newGame(1_000);
  s.now = 50_000;
  s.stats.relocations = 1;
  s.blueprints.total = 10;
  s.earnedAllTime = 1e20;
  s.money = 5e13;
  s.city = { built: 2, poured: 4.5e13, clearedAtPlayMs: null, bestClearMs: 3_600_000 };
  return s;
}

describe("cityFromSave", () => {
  it("starts empty when the save has no city (older saves)", () => {
    expect(cityFromSave(undefined)).toEqual(newCity());
    expect(cityFromSave("x")).toEqual(newCity());
    expect(cityFromSave([1, 2])).toEqual(newCity());
  });

  it("keeps a good value as it is", () => {
    const c = { built: 3, poured: 12_345, clearedAtPlayMs: 9_000, bestClearMs: 8_000 };
    expect(cityFromSave(c)).toEqual(c);
  });

  it("fixes broken numbers instead of dropping the save", () => {
    expect(cityFromSave({ built: 2.7, poured: -5 })).toMatchObject({ built: 2, poured: 0 });
    expect(cityFromSave({ built: 99, poured: 5 })).toMatchObject({ built: CITY.length, poured: 0 });
    expect(cityFromSave({ built: -1, poured: Number.NaN })).toMatchObject({ built: 0, poured: 0 });
    expect(cityFromSave({ built: 0, poured: 1e30 }).poured).toBe(CITY[0]!.cost);
    expect(cityFromSave({ built: "3", poured: "9" })).toMatchObject({ built: 0, poured: 0 });
  });

  it("keeps the shorter record, and uses the first clear when no best is saved", () => {
    expect(cityFromSave({ built: 5, clearedAtPlayMs: 900, bestClearMs: null }).bestClearMs).toBe(
      900,
    );
    expect(cityFromSave({ built: 5, clearedAtPlayMs: 900, bestClearMs: 700 }).bestClearMs).toBe(
      700,
    );
    expect(cityFromSave({ built: 5, clearedAtPlayMs: 500, bestClearMs: 700 }).bestClearMs).toBe(
      500,
    );
    expect(cityFromSave({ clearedAtPlayMs: -1, bestClearMs: Infinity })).toMatchObject({
      clearedAtPlayMs: null,
      bestClearMs: null,
    });
  });
});

describe("city in saves written here", () => {
  it("round-trips through encode and decode", () => {
    const s = midCity();
    const got = decode(encode(s, s.now, "tab"));
    expect(got.ok).toBe(true);
    if (got.ok) expect(got.state.city).toEqual(s.city);
  });

  it("survives a relocation here", () => {
    const s = midCity();
    expect(relocate(s)).toBeGreaterThan(0);
    expect(s.city).toEqual(midCity().city);
  });

  it("the content has five stages that cost more each time", () => {
    expect(CONTENT.city).toBe(CITY);
    expect(CITY).toHaveLength(5);
    for (let i = 1; i < CITY.length; i++) expect(CITY[i]!.cost).toBeGreaterThan(CITY[i - 1]!.cost);
  });
});

describe("older pages carry the city through (no version bump)", () => {
  const readers = {
    v1: decodeV1,
    eb07498: decodeEb07498,
    "58040e8": decode58040e8,
    "4295fe2 (live)": decode4295fe2,
  } as const;

  it.each(Object.keys(readers) as (keyof typeof readers)[])(
    "the %s page reads a save written here and keeps city",
    (name) => {
      const s = midCity();
      const got = readers[name](encode(s, s.now, "tab"));
      expect(got.ok).toBe(true);
      if (got.ok) expect(json(got.state).city).toEqual(json(s.city));
    },
  );

  it("the live page relocates, saves again, and this version still has the city", () => {
    const s = midCity();
    const there = decode4295fe2(encode(s, s.now, "tab"));
    expect(there.ok).toBe(true);
    if (!there.ok) return;
    const before = there.state.stats.relocations;
    expect(relocate4295fe2(there.state)).toBeGreaterThan(0);
    expect(there.state.stats.relocations).toBe(before + 1);
    // その版の移転は決まった欄だけ差し替えるので、知らない欄 city には触らない
    expect(json(there.state).city).toEqual(json(s.city));
    const back = decode(encode4295fe2(there.state, there.state.now + 1_000, "old-tab"));
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.state.city).toEqual(s.city);
    expect(back.state.stats.relocations).toBe(before + 1);
    expect(back.state.money).toBe(0);
  });

  it("a save from before the city loads here with an empty city", () => {
    const s = midCity();
    const { city: _, ...old } = s;
    const got = decode(encode4295fe2(old as GameState, s.now, "old-tab"));
    expect(got.ok).toBe(true);
    if (got.ok) expect(got.state.city).toEqual(newCity());
  });
});
