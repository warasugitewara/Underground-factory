// 地底のワーム（C6、Cookie Clicker の Wrinkler から）。巣穴を開けて呼ぶと、深い層にワームが付く。
// 1匹ごとに収入の一部を吸ってお腹にため、押して倒すと吸った分より多く返る（長く付いているほど多い）。
// 呼ぶかどうかは自分で決める（止めれば新しくは出ない）。留守中も吸うが、新しくは出ない。
import { BALANCE } from "../content";
import type { Content } from "../content";
import { unlockedLayers } from "./dig";
import { newWorms } from "./state";
import type { GameState, Rng, Worm } from "./types";

const HOUR_MS = 3_600_000;

/** ワームが吸う収入の割合（いまの数で）。 */
export function wormSuck(s: GameState): number {
  return Math.min(1, s.worms.list.length * BALANCE.worm.suck);
}

/**
 * 収入 gain（お金）のうち、ワームが吸う分をそれぞれのお腹に入れ、吸った合計を返す
 * （呼び出し側は gain からこれを引く）。ワームがいなければ 0。
 */
export function feedWorms(s: GameState, gain: number): number {
  const n = s.worms.list.length;
  if (n === 0 || !(gain > 0)) return 0;
  const each = gain * BALANCE.worm.suck;
  for (const w of s.worms.list) w.eaten += each;
  return each * n;
}

/** 倒したときに、ためた分の何倍が返るか（付いていた時間で増える。金色はさらに倍）。 */
export function wormReturnMul(s: GameState, w: Worm): number {
  const { returnBase, returnPerHour, returnMax, goldenMul } = BALANCE.worm;
  const hours = Math.max(0, s.now - w.since) / HOUR_MS;
  const m = Math.min(returnMax, returnBase + returnPerHour * hours);
  return w.golden ? m * goldenMul : m;
}

/** 倒したときに返るお金。 */
export function wormReward(s: GameState, w: Worm): number {
  return w.eaten * wormReturnMul(s, w);
}

/** いるワームを全部倒したときに返るお金の合計。 */
export function wormsReward(s: GameState): number {
  let sum = 0;
  for (const w of s.worms.list) sum += wormReward(s, w);
  return sum;
}

/** 巣穴を開けられる深さか。 */
export function canOpenNest(s: GameState): boolean {
  return s.depth >= BALANCE.worm.depth;
}

/** 巣穴を開ける（お金を払って、すぐに呼び始める）。 */
export function openNest(s: GameState): boolean {
  if (s.worms.nest || !canOpenNest(s) || s.money < BALANCE.worm.nestCost) return false;
  s.money -= BALANCE.worm.nestCost;
  s.worms.nest = true;
  s.worms.calling = true;
  s.worms.nextSpawnAt = s.now + BALANCE.worm.spawnMs[0];
  return true;
}

/** 呼ぶ・止める（無料）。呼び始めたら、最初の1匹は spawnMs の短いほうのあと。 */
export function setWormCalling(s: GameState, on: boolean): boolean {
  if (!s.worms.nest || s.worms.calling === on) return false;
  s.worms.calling = on;
  if (on) s.worms.nextSpawnAt = s.now + BALANCE.worm.spawnMs[0];
  return true;
}

/** ワームが付く層：着いた層のうち BALANCE.worm.depth より深いところから始まる層（無ければいま掘っている層）。 */
function wormLayers(s: GameState, c: Content): string[] {
  const open = unlockedLayers(s, c);
  const deep = open.filter((l) => l.startDepth >= BALANCE.worm.depth).map((l) => l.id);
  return deep.length > 0 ? deep : open.slice(-1).map((l) => l.id);
}

/** 遊んでいるあいだに呼ぶ（ティックごと）。新しく出たら true。乱数は出すときだけ使う。 */
export function updateWorms(s: GameState, c: Content, rng: Rng): boolean {
  const w = s.worms;
  if (!w.nest || !w.calling || s.now < w.nextSpawnAt) return false;
  const [lo, hi] = BALANCE.worm.spawnMs;
  if (w.list.length >= BALANCE.worm.max) {
    // いっぱい：1匹倒されるまで、短い間隔で見に来る
    w.nextSpawnAt = s.now + lo;
    return false;
  }
  const layers = wormLayers(s, c);
  if (layers.length === 0) return false;
  const layer = layers[Math.min(layers.length - 1, Math.floor(rng() * layers.length))]!;
  w.list.push({
    id: w.nextId++,
    layer,
    u: 0.3 + rng() * 0.6,
    v: 0.25 + rng() * 0.5,
    eaten: 0,
    since: s.now,
    golden: rng() < BALANCE.worm.goldenChance,
  });
  w.nextSpawnAt = s.now + lo + rng() * (hi - lo);
  return true;
}

/** 倒したワームのぶんを受け取る（お金・稼いだ額に足し、倒した数を数える）。 */
function take(s: GameState, w: Worm): number {
  const gain = wormReward(s, w);
  s.money += gain;
  s.earnedThisRun += gain;
  s.earnedAllTime += gain;
  s.worms.popped += 1;
  if (w.golden) s.worms.goldenPopped += 1;
  return gain;
}

/** ワーム id を倒す。返ったお金と、金色だったかを返す（いなければ null）。 */
export function popWorm(s: GameState, id: number): { money: number; golden: boolean } | null {
  const i = s.worms.list.findIndex((w) => w.id === id);
  if (i < 0) return null;
  const [w] = s.worms.list.splice(i, 1);
  return { money: take(s, w!), golden: w!.golden };
}

/** 全部倒す。返ったお金の合計を返す。 */
export function popAllWorms(s: GameState): number {
  let sum = 0;
  for (const w of s.worms.list) sum += take(s, w);
  s.worms.list = [];
  return sum;
}

/** 移転：ワームを倒して受け取ってから、巣穴とワームを消す（倒した数は残す）。 */
export function resetWormsForRelocation(s: GameState): void {
  popAllWorms(s);
  s.worms = { ...newWorms(s.now), popped: s.worms.popped, goldenPopped: s.worms.goldenPopped };
}
