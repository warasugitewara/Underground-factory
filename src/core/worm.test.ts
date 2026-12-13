// 地底のワーム（C6）。
import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { Game, seededRng } from "./game";
import { applyOffline } from "./offline";
import { relocate } from "./prestige";
import { newGame } from "./state";
import { tick } from "./tick";
import type { GameState, Rng } from "./types";
import {
  feedWorms,
  openNest,
  popAllWorms,
  popWorm,
  setWormCalling,
  updateWorms,
  wormReturnMul,
  wormReward,
  wormSuck,
} from "./worm";

const H = 3_600_000;
const W = BALANCE.worm;

/** 鉄の層まで掘って、表土で稼いでいる工場（巣穴はまだ）。 */
function factory(): GameState {
  const s = newGame(0);
  s.depth = 200;
  s.cat.mood = 0;
  s.fever.nextSpawnAt = 1e15;
  s.cat.nextFindAt = 1e15;
  const add = (type: string, layer: string, n: number) => {
    for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
  };
  add("drill", "topsoil", 10);
  add("belt", "topsoil", 10);
  add("ship-depot", "surface", 10);
  return s;
}

/** 呼ばれた回数を数える乱数。 */
function counting(v = 0.5): Rng & { calls: number } {
  const f = (() => {
    f.calls++;
    return v;
  }) as Rng & { calls: number };
  f.calls = 0;
  return f;
}

function withWorms(n: number): GameState {
  const s = factory();
  s.money = W.nestCost;
  expect(openNest(s)).toBe(true);
  for (let i = 0; i < n; i++) {
    s.now = s.worms.nextSpawnAt;
    expect(updateWorms(s, CONTENT, () => 0.5)).toBe(true);
  }
  // みんな今付いたことにする（倒したときの倍率をそろえる）
  for (const w of s.worms.list) w.since = s.now;
  return s;
}

describe("worm nest", () => {
  it("nothing happens (and no random numbers are used) before the nest is opened", () => {
    const s = factory();
    const rng = counting();
    s.now = 1e9;
    expect(updateWorms(s, CONTENT, rng)).toBe(false);
    expect(rng.calls).toBe(0);
    expect(s.worms.list).toEqual([]);
  });
  it("needs the depth and the money, and starts calling at once", () => {
    const s = factory();
    s.depth = W.depth - 1;
    s.money = 1e12;
    expect(openNest(s)).toBe(false);
    s.depth = W.depth;
    s.money = W.nestCost - 1;
    expect(openNest(s)).toBe(false);
    s.money = W.nestCost;
    expect(openNest(s)).toBe(true);
    expect(s.money).toBe(0);
    expect(s.worms).toMatchObject({ nest: true, calling: true, nextSpawnAt: W.spawnMs[0] });
    expect(openNest(s)).toBe(false);
  });
  it("spawns worms in the deep layers up to the maximum, then waits", () => {
    const s = withWorms(W.max);
    expect(s.worms.list).toHaveLength(W.max);
    expect(new Set(s.worms.list.map((w) => w.id)).size).toBe(W.max);
    // 鉄の層（150m から）にだけ付く
    for (const w of s.worms.list) expect(w.layer).toBe("iron");
    s.now = s.worms.nextSpawnAt;
    expect(updateWorms(s, CONTENT, () => 0.5)).toBe(false);
    expect(s.worms.list).toHaveLength(W.max);
    expect(s.worms.nextSpawnAt).toBe(s.now + W.spawnMs[0]);
  });
  it("stops spawning when calling is off (the worms that are there stay)", () => {
    const s = withWorms(2);
    expect(setWormCalling(s, false)).toBe(true);
    s.now += 1e9;
    expect(updateWorms(s, CONTENT, () => 0.5)).toBe(false);
    expect(s.worms.list).toHaveLength(2);
    expect(setWormCalling(s, true)).toBe(true);
    expect(s.worms.nextSpawnAt).toBe(s.now + W.spawnMs[0]);
  });
  it("a golden worm is rare", () => {
    const s = withWorms(0);
    s.now = s.worms.nextSpawnAt;
    updateWorms(s, CONTENT, () => W.goldenChance / 2);
    expect(s.worms.list[0]!.golden).toBe(true);
  });
});

describe("sucking and popping", () => {
  it("each worm sucks its share of the income into its belly", () => {
    const s = withWorms(3);
    expect(wormSuck(s)).toBeCloseTo(3 * W.suck, 12);
    const sucked = feedWorms(s, 1000);
    expect(sucked).toBeCloseTo(3 * W.suck * 1000, 9);
    for (const w of s.worms.list) expect(w.eaten).toBeCloseTo(W.suck * 1000, 9);
    expect(feedWorms(s, -5)).toBe(0);
  });
  it("a tick earns the income minus what the worms suck", () => {
    const a = factory();
    const b = withWorms(2);
    a.now = b.now;
    tick(a, CONTENT, 100, seededRng(1));
    tick(b, CONTENT, 100, seededRng(1));
    const gross = a.money;
    expect(gross).toBeGreaterThan(0);
    expect(b.money).toBeCloseTo(gross * (1 - 2 * W.suck), 9);
    const eaten = b.worms.list.reduce((n, w) => n + w.eaten, 0);
    expect(b.money + eaten).toBeCloseTo(gross, 9);
  });
  it("popping returns more than was sucked, and more the longer it stayed", () => {
    const s = withWorms(1);
    const w = s.worms.list[0]!;
    w.eaten = 1000;
    expect(wormReturnMul(s, w)).toBeCloseTo(W.returnBase, 12);
    s.now = w.since + 2 * H;
    expect(wormReturnMul(s, w)).toBeCloseTo(W.returnBase + 2 * W.returnPerHour, 12);
    s.now = w.since + 100 * H;
    expect(wormReturnMul(s, w)).toBe(W.returnMax);
    w.golden = true;
    expect(wormReward(s, w)).toBeCloseTo(1000 * W.returnMax * W.goldenMul, 9);
    const money = s.money;
    const r = popWorm(s, w.id);
    expect(r).toEqual({ money: 1000 * W.returnMax * W.goldenMul, golden: true });
    expect(s.money - money).toBeCloseTo(r!.money, 9);
    expect(s.worms.list).toEqual([]);
    expect(s.worms.popped).toBe(1);
    expect(s.worms.goldenPopped).toBe(1);
    expect(popWorm(s, w.id)).toBeNull();
  });
  it("popping all adds every reward to the money and to what was earned", () => {
    const s = withWorms(3);
    for (const w of s.worms.list) w.eaten = 100;
    const earned = s.earnedAllTime;
    expect(popAllWorms(s)).toBeCloseTo(3 * 100 * W.returnBase, 9);
    expect(s.earnedAllTime - earned).toBeCloseTo(3 * 100 * W.returnBase, 9);
    expect(s.worms.list).toEqual([]);
    expect(s.worms.popped).toBe(3);
  });
});

describe("while away, through the Game and on relocation", () => {
  it("worms keep sucking while away but no new ones come", () => {
    const s = withWorms(2);
    const before = s.worms.nextSpawnAt;
    applyOffline(s, CONTENT, 2 * H);
    expect(s.worms.list).toHaveLength(2);
    expect(s.worms.list[0]!.eaten).toBeGreaterThan(0);
    expect(s.worms.nextSpawnAt).toBe(before);
  });
  it("the Game spawns, emits and pops", () => {
    const s = factory();
    s.money = W.nestCost;
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(4) });
    let spawned = 0;
    g.on("wormSpawn", () => spawned++);
    expect(g.openWormNest()).toBe(true);
    // 留守の扱いにならないように、1秒ずつ進める
    for (let t = 0; t <= W.spawnMs[0] + 1_000; t += 1_000) g.advance(t);
    expect(spawned).toBe(1);
    const id = g.state.worms.list[0]!.id;
    expect(g.popWorm(id)?.money).toBeGreaterThan(0);
    expect(g.popAllWorms()).toBe(0);
  });
  it("loading a save shifts the worms' times with the rest", () => {
    const s = withWorms(1);
    const since = s.worms.list[0]!.since;
    const next = s.worms.nextSpawnAt;
    const g = new Game({ content: CONTENT, state: newGame(0), rng: seededRng(1) });
    g.advance(10 * H);
    const delta = 10 * H - s.now;
    g.replaceState(s);
    expect(g.state.worms.list[0]!.since).toBe(since + delta);
    expect(g.state.worms.nextSpawnAt).toBe(next + delta);
  });
  it("relocating pops the worms first (their money counts toward blueprints) and closes the nest", () => {
    const s = withWorms(2);
    s.earnedThisRun = s.earnedAllTime = 1e15;
    for (const w of s.worms.list) w.eaten = 1e14;
    const n = relocate(s);
    expect(n).toBeGreaterThan(0);
    expect(s.earnedAllTime).toBeCloseTo(1e15 + 2 * 1e14 * W.returnBase, -3);
    expect(s.worms).toMatchObject({ nest: false, calling: false, list: [], popped: 2 });
    expect(s.money).toBe(0);
  });
});
