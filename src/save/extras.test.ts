// あとで足した3つの欄（地底のワーム・季節の鉱石・部品と自動クラフト）のセーブ。版は上げない。
import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { Game, seededRng } from "../core/game";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { unpackMachines as unpackEb07498 } from "./__fixtures__/eb07498-compact";
import {
  decode as decodeEb07498,
  isNewerVersion as isNewerEb07498,
} from "./__fixtures__/eb07498-serialize";
import { isGameState as isGameStateEb07498 } from "./__fixtures__/eb07498-shape";
import { decode as decodeV1 } from "./__fixtures__/v1-decoder";
import v1Save from "./__fixtures__/v1-save.json";
import { craftFromSave, seasonsFromSave, wormsFromSave } from "./extras";
import { checksum, decode, encode } from "./serialize";

/** ワームがいて、季節の鉱石を見つけていて、工房で部品を作っている工場。 */
function withExtras(): GameState {
  const s = newGame(1_000);
  s.depth = 350;
  s.money = 1e9;
  s.fever.nextSpawnAt = 1e15;
  s.cat.nextFindAt = 1e15;
  const g = new Game({ content: CONTENT, state: s, rng: seededRng(7) });
  for (const [t, l] of [
    ["drill", "iron"],
    ["belt", "iron"],
    ["smelter", "iron"],
    ["gen-coal", "iron"],
    ["ship-depot", "surface"],
  ] as const)
    g.buyMachine(t, l);
  expect(g.openWormNest()).toBe(true);
  expect(g.buyWorkshop()).toBe(true);
  for (let t = 0; t <= BALANCE.worm.spawnMs[1] * 2; t += 1_000) g.advance(1_000 + t);
  expect(s.worms.list.length).toBeGreaterThan(0);
  s.seasons = { found: ["halloween-1", "halloween-2"], progress: 2 };
  s.craft.stock = { gear: 12.5 };
  s.craft.upgrades = ["gear-gearbox"];
  return s;
}

function envelope(data: unknown, v = 1): string {
  const text = JSON.stringify(data);
  return JSON.stringify({
    app: "underground-factory",
    v,
    savedAt: 1,
    sum: checksum(text),
    data: text,
  });
}

const KEYS = ["worms", "seasons", "craft"] as const;

describe("worms, season ores and the workshop in saves (no version bump, new top-level fields)", () => {
  it("the OLD v1 decoder accepts it, and writing its state back keeps the new fields", () => {
    const s = withExtras();
    const text = encode(s, 5_000, "tab");
    expect(JSON.parse(text).v).toBe(1);
    const old = decodeV1(text);
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    const back = JSON.parse(JSON.stringify(old.state)) as GameState;
    const again = decode(envelope(back));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    for (const k of KEYS) expect(again.state[k], k).toEqual(s[k]);
  });

  it("the shape check of eb07498 accepts it too, compact or not", () => {
    const s = withExtras();
    for (const compact of [false, true]) {
      const env = JSON.parse(encode(s, 5_000, "tab", { compact }));
      const data = JSON.parse(env.data);
      if (compact && data.machineGroups) {
        data.machines = unpackEb07498(data.machineGroups);
        delete data.machineGroups;
      }
      expect(isGameStateEb07498(data)).toBe(true);
    }
  });

  it("the verbatim eb07498 decoder reads it, plain and compact", () => {
    const s = withExtras();
    for (const compact of [false, true]) {
      const text = encode(s, 5_000, "tab", { compact });
      expect(isNewerEb07498(text)).toBe(false);
      const old = decodeEb07498(text);
      expect(old.ok).toBe(true);
      if (!old.ok) return;
      expect(old.state.machines).toEqual(s.machines);
    }
  });

  it("reads it back unchanged, plain and compact", () => {
    const s = withExtras();
    for (const compact of [false, true]) {
      expect(decode(encode(s, 5_000, "tab", { compact }))).toEqual({
        ok: true,
        state: s,
        savedAt: 5_000,
        tab: "tab",
      });
    }
  });

  it("fills the defaults for saves from before (the real v1 save, v1 and v2 saves without them)", () => {
    const v1 = decode(JSON.stringify(v1Save));
    expect(v1.ok).toBe(true);
    if (!v1.ok) return;
    expect(v1.state.worms).toEqual(newGame(v1.state.now).worms);
    expect(v1.state.seasons).toEqual({ found: [], progress: 0 });
    expect(v1.state.craft).toEqual({ level: 0, make: [], stock: {}, upgrades: [] });
    const raw = withExtras() as unknown as Record<string, unknown>;
    for (const k of KEYS) delete raw[k];
    for (const v of [1, 2, 3]) {
      const r = decode(envelope(raw, v));
      expect(r.ok && r.state.craft.level).toBe(0);
      expect(r.ok && r.state.worms.nest).toBe(false);
    }
  });
});

describe("fixing broken fields instead of rejecting the save", () => {
  it("worms: drops bad and duplicate worms, keeps at most max, fixes the next id and future times", () => {
    const now = 10_000;
    const good = { id: 3, layer: "iron", u: 0.5, v: 0.5, eaten: 10, since: 5_000, golden: true };
    const w = wormsFromSave(
      {
        nest: true,
        calling: true,
        nextSpawnAt: 20_000,
        nextId: 2,
        popped: 4,
        goldenPopped: 9,
        list: [
          good,
          { ...good }, // 同じ id
          { id: -1, layer: "iron" },
          { id: 4, layer: 5 },
          null,
          { id: 5, layer: "gold", u: 7, v: -1, eaten: -3, since: 99_999, golden: "yes" },
          ...[6, 7, 8, 9, 10].map((id) => ({ ...good, id })),
        ],
      },
      now,
    );
    expect(w.list.map((x) => x.id)).toEqual([3, 5, 6, 7, 8]);
    expect(w.list[1]).toEqual({
      id: 5,
      layer: "gold",
      u: 1,
      v: 0,
      eaten: 0,
      since: now,
      golden: false,
    });
    expect(w.nextId).toBe(9);
    expect(w.goldenPopped).toBe(4);
    expect(w.nextSpawnAt).toBe(20_000);
    // 巣穴が無ければ呼べない
    expect(wormsFromSave({ nest: false, calling: true }, now).calling).toBe(false);
    for (const bad of [null, 3, "x", []])
      expect(wormsFromSave(bad, now)).toEqual(newGame(now).worms);
  });
  it("seasons: keeps only strings, once each", () => {
    expect(seasonsFromSave({ found: ["a", 1, "a", "b"], progress: 1.5 })).toEqual({
      found: ["a", "b"],
      progress: 0,
    });
    expect(seasonsFromSave("x")).toEqual({ found: [], progress: 0 });
  });
  it("craft: clamps the level and keeps only positive part counts", () => {
    const c = craftFromSave(
      JSON.parse(`{
        "level": 99,
        "make": ["gear", 3],
        "stock": { "gear": 5, "circuit": -1, "core": "x", "__proto__": 9 },
        "upgrades": ["gear-gearbox", "gear-gearbox"]
      }`),
    );
    expect(c).toEqual({
      level: BALANCE.craft.maxLevel,
      make: ["gear"],
      stock: { gear: 5 },
      upgrades: ["gear-gearbox"],
    });
    expect(Object.getPrototypeOf(c.stock)).toBe(Object.prototype);
    expect(craftFromSave({ level: -1 }).level).toBe(0);
  });
  it("a save with broken fields still loads", () => {
    const s = withExtras();
    const r = decode(envelope({ ...s, worms: "x", seasons: 3, craft: [1] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.money).toBe(s.money);
    expect(r.state.craft.level).toBe(0);
  });
});
