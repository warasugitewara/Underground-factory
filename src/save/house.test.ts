import { describe, expect, it } from "vite-plus/test";
import { HOUSE, furniture as FURNITURE } from "../content/house";
import { relocate } from "../core/prestige";
import { newGame, newHouse } from "../core/state";
import type { GameState } from "../core/types";
import { relocate as relocate41f13d2 } from "./__fixtures__/41f13d2-prestige";
import { decode as decode41f13d2, encode as encode41f13d2 } from "./__fixtures__/41f13d2-serialize";
import { relocate as relocate4295fe2 } from "./__fixtures__/4295fe2-prestige";
import { decode as decode4295fe2, encode as encode4295fe2 } from "./__fixtures__/4295fe2-serialize";
import { decode as decode58040e8 } from "./__fixtures__/58040e8-serialize";
import { decode as decodeEb07498 } from "./__fixtures__/eb07498-serialize";
import { decode as decodeV1 } from "./__fixtures__/v1-decoder";
import { houseFromSave } from "./house";
import { decode, encode } from "./serialize";

/**
 * 家の中（家具と猫の見た目）のセーブ。版は上げずに、いちばん上の欄 house に置く（工場都市と同じ決め事）。
 * これまで公開したページ（写しは __fixtures__。41f13d2 がいま公開中）が、この版の書いたセーブを読んでも、
 * 移転しても、書き直しても、家具と見た目が消えないことを確かめる。
 */
const json = (x: unknown) => JSON.parse(JSON.stringify(x));

/** 家具を7つ持ち、4つ置いて、黒猫に金の鈴。まだ移転できるだけ稼いでいる。 */
function furnished(): GameState {
  const s = newGame(1_000);
  s.now = 50_000;
  s.stats.relocations = 1;
  s.blueprints.total = 10;
  s.earnedAllTime = 1e20;
  s.money = 5e13;
  s.house = {
    owned: ["cushion", "clock", "desk", "specimens", "stove", "map", "tower"],
    placed: ["cushion", "clock", "desk", "map"],
    coat: "black",
    collar: "bell",
    seen: 2,
  };
  return s;
}

describe("houseFromSave", () => {
  it("keeps how far the house hint was seen (0..2), and resets anything else to 0", () => {
    expect(houseFromSave({ seen: 1 }).seen).toBe(1);
    expect(houseFromSave({ seen: 2 }).seen).toBe(2);
    for (const bad of [3, -1, 1.5, "2", null, undefined])
      expect(houseFromSave({ seen: bad }).seen).toBe(0);
  });

  it("starts with no furniture and a plain tabby when the save has no house (older saves)", () => {
    expect(houseFromSave(undefined)).toEqual(newHouse());
    expect(houseFromSave("x")).toEqual(newHouse());
    expect(houseFromSave([1, 2])).toEqual(newHouse());
  });

  it("keeps a good value as it is", () => {
    expect(houseFromSave(furnished().house)).toEqual(furnished().house);
  });

  it("drops unknown or repeated furniture, and furniture placed but not owned", () => {
    const h = houseFromSave({
      owned: ["clock", "nope", "clock", 3, "desk"],
      placed: ["desk", "sofa", "desk", "clock", null],
    });
    expect(h.owned).toEqual(["clock", "desk"]);
    expect(h.placed).toEqual(["desk", "clock"]);
  });

  it("places no more than the slots of each kind", () => {
    const walls = FURNITURE.filter((f) => f.spot === "wall").map((f) => f.id);
    const h = houseFromSave({ owned: walls, placed: walls });
    expect(h.placed).toEqual(walls.slice(0, HOUSE.slots.wall));
  });

  it("falls back to the default look when it is unknown or not unlocked yet", () => {
    expect(houseFromSave({ coat: "plaid", collar: 7 })).toMatchObject({
      coat: "tabby",
      collar: "none",
    });
    // 金色の毛は家具を全部、金の鈴は6つそろえてから
    expect(houseFromSave({ owned: ["clock"], coat: "gold", collar: "bell" })).toMatchObject({
      coat: "tabby",
      collar: "none",
    });
    const all = FURNITURE.map((f) => f.id);
    expect(houseFromSave({ owned: all, coat: "gold", collar: "bell" })).toMatchObject({
      coat: "gold",
      collar: "bell",
    });
  });
});

describe("house in saves written here", () => {
  it("round-trips through encode and decode (normal and compact)", () => {
    const s = furnished();
    for (const compact of [false, true]) {
      const got = decode(encode(s, s.now, "tab", { compact }));
      expect(got.ok).toBe(true);
      if (got.ok) expect(got.state.house).toEqual(s.house);
    }
  });

  it("survives a relocation here", () => {
    const s = furnished();
    expect(relocate(s)).toBeGreaterThan(0);
    expect(s.house).toEqual(furnished().house);
  });

  it("a save with a broken house still loads (the house is fixed, not the whole save dropped)", () => {
    const s = furnished();
    (s as unknown as { house: unknown }).house = { owned: "x", placed: 5 };
    const got = decode(encode(s, s.now, "tab"));
    expect(got.ok).toBe(true);
    if (got.ok) expect(got.state.house).toEqual(newHouse());
  });
});

describe("older pages carry the house through (no version bump)", () => {
  const readers = {
    v1: decodeV1,
    eb07498: decodeEb07498,
    "58040e8": decode58040e8,
    "4295fe2": decode4295fe2,
    "41f13d2 (live)": decode41f13d2,
  } as const;

  it.each(Object.keys(readers) as (keyof typeof readers)[])(
    "the %s page reads a save written here and keeps house",
    (name) => {
      const s = furnished();
      const got = readers[name](encode(s, s.now, "tab"));
      expect(got.ok).toBe(true);
      if (got.ok) expect(json(got.state).house).toEqual(json(s.house));
    },
  );

  const pages = [
    ["41f13d2 (live)", decode41f13d2, relocate41f13d2, encode41f13d2],
    ["4295fe2", decode4295fe2, relocate4295fe2, encode4295fe2],
  ] as const;

  it.each(pages)(
    "the %s page relocates, saves again, and this version still has the house",
    (_, read, move, write) => {
      const s = furnished();
      const there = read(encode(s, s.now, "tab"));
      expect(there.ok).toBe(true);
      if (!there.ok) return;
      const before = there.state.stats.relocations;
      expect(move(there.state)).toBeGreaterThan(0);
      // その版の移転は決まった欄だけ差し替えるので、知らない欄 house には触らない
      expect(json(there.state).house).toEqual(json(s.house));
      const back = decode(write(there.state, there.state.now + 1_000, "old-tab"));
      expect(back.ok).toBe(true);
      if (!back.ok) return;
      expect(back.state.house).toEqual(s.house);
      expect(back.state.stats.relocations).toBe(before + 1);
    },
  );

  it("a save from before the house loads here with an empty house", () => {
    const s = furnished();
    const { house: _, ...old } = s;
    const got = decode(encode41f13d2(old as GameState, s.now, "old-tab"));
    expect(got.ok).toBe(true);
    if (got.ok) expect(got.state.house).toEqual(newHouse());
  });
});
