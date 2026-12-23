import { BALANCE } from "../content";
import type { Content, Stage } from "../content";
import { comboCount, SPECIAL_STAGES } from "./combo";
import { unlockedLayers } from "./dig";
import { collectEffects, mult } from "./effects";
import { machineIndex } from "./machine-index";
import { earn } from "./money";
import { computeRates, currentLayer } from "./rates";
import { findSeasonOre } from "./season";
import type {
  ActiveFever,
  FeverClaim,
  FeverKind,
  FeverOutcome,
  FeverSpot,
  FeverViewHint,
  GameState,
  Rng,
} from "./types";

/** 時間つきで効くもの（ラッキーはその場でお金になるだけ。工程スペシャルは別の欄に持つ）。 */
type TimedKind = Exclude<FeverKind, "lucky">;
const DURATION_MS: Record<TimedKind, number> = {
  frenzy: 60_000,
  drillRush: 15_000,
};

function scheduleNext(s: GameState, c: Content, rng: Rng): void {
  const k = mult(collectEffects(s, c), { kind: "feverInterval" });
  const lo = BALANCE.feverIntervalMs[0] * k;
  const hi = BALANCE.feverIntervalMs[1] * k;
  s.fever.nextSpawnAt = s.now + lo + rng() * (hi - lo);
}

/** 工程スペシャルの倍率：1台ごとに +specialPerMachine、上限 specialMaxMul。 */
export function specialMul(count: number): number {
  return Math.min(BALANCE.specialMaxMul, 1 + BALANCE.specialPerMachine * count);
}

/**
 * 工程スペシャルを引ける工程と、その台数（地上・全部の層を合わせて specialMinMachines 台以上）。
 * 台数は機械の索引から数える（機械の一覧はなめない）。並びは SPECIAL_STAGES の順。
 */
export function specialCandidates(s: GameState, c: Content): { stage: Stage; count: number }[] {
  const idx = machineIndex(s);
  const counts = new Map<Stage, number>();
  for (const d of c.machines) {
    const n = idx.totals.get(d.id) ?? 0;
    if (n > 0) counts.set(d.stage, (counts.get(d.stage) ?? 0) + n);
  }
  const out: { stage: Stage; count: number }[] = [];
  for (const stage of SPECIAL_STAGES) {
    const count = counts.get(stage) ?? 0;
    if (count >= BALANCE.specialMinMachines) out.push({ stage, count });
  }
  return out;
}

/** 見える範囲が使えないとき：最前線の層の、最前線から上へこの割合までに出す。 */
const FRONTIER_BAND = 0.35;
/**
 * 見える範囲が使えないときの横の範囲（層の幅の割合）。左端の縦穴・最前線の岩・掘削機の部屋を避ける
 * （描画側のテストで、この範囲が岩と部屋の右に収まることを確かめている）。
 */
export const FEVER_FALLBACK_U: readonly [number, number] = [0.3, 0.95];
/** 避ける箱に当たったとき、選び直す回数。 */
const PLACE_TRIES = 8;

type Place = Omit<FeverSpot, "expiresAt">;
type VisibleLayer = FeverViewHint["layers"][number];
type Interval = [number, number];

/** [lo, hi] から、箱の横の範囲を取り除いた残り。 */
function subtract(lo: number, hi: number, cut: Interval[]): Interval[] {
  let rest: Interval[] = [[lo, hi]];
  for (const [a, b] of cut) {
    rest = rest.flatMap(([x, y]): Interval[] => {
      if (b <= x || a >= y) return [[x, y]];
      const out: Interval[] = [];
      if (a > x) out.push([x, a]);
      if (b < y) out.push([b, y]);
      return out;
    });
  }
  return rest.filter(([x, y]) => y > x);
}

/** 見えている縦の長さに比例して層を選ぶ（r は 0 から長さの合計まで）。 */
function pickLayer(layers: VisibleLayer[], r: number): VisibleLayer {
  for (const h of layers) {
    r -= h.v1 - h.v0;
    if (r < 0) return h;
  }
  return layers[layers.length - 1]!;
}

/** 層 layer の高さ v で、避ける箱を除いた横の範囲から選ぶ。空いていなければ null。 */
function pickU(hint: FeverViewHint, layer: string, v: number, rng: Rng): number | null {
  const cut = (hint.avoid ?? [])
    .filter((b) => b.layer === layer && v >= b.v0 && v <= b.v1)
    .map((b): Interval => [b.u0, b.u1]);
  const free = subtract(hint.u0, hint.u1, cut);
  const width = free.reduce((a, [x, y]) => a + (y - x), 0);
  if (width <= 0) return null;
  let w = rng() * width;
  for (const [x, y] of free) {
    if (w <= y - x) return x + w;
    w -= y - x;
  }
  const [x, y] = free[free.length - 1]!;
  return (x + y) / 2;
}

/** 見えていて、もう掘った範囲から選ぶ。使える範囲が無い・避ける箱でふさがっていれば null。 */
function visiblePlace(s: GameState, c: Content, rng: Rng, hint: FeverViewHint): Place | null {
  const dug = new Set(unlockedLayers(s, c).map((l) => l.id));
  const usable = hint.layers.filter((h) => dug.has(h.layer) && h.v1 > h.v0);
  if (usable.length === 0 || !(hint.u1 >= hint.u0)) return null;
  const total = usable.reduce((a, h) => a + (h.v1 - h.v0), 0);
  for (let i = 0; i < PLACE_TRIES; i++) {
    const { layer, v0, v1 } = pickLayer(usable, rng() * total);
    const v = v0 + rng() * (v1 - v0);
    const u = pickU(hint, layer, v, rng);
    if (u !== null) return { layer, u, v };
  }
  return null;
}

/** 最前線のあたりから選ぶ（いま掘っている層の、最前線より上。左端の縦穴と岩は避ける）。 */
function frontierPlace(s: GameState, c: Content, rng: Rng): Place {
  const layer = currentLayer(s.depth, c);
  const span = layer.endDepth - layer.startDepth;
  const f = Number.isFinite(span) && span > 0 ? (s.depth - layer.startDepth) / span : 0.5;
  const bottom = Math.min(1, Math.max(0, f));
  const top = Math.max(0, bottom - FRONTIER_BAND);
  const [u0, u1] = FEVER_FALLBACK_U;
  return { layer: layer.id, u: u0 + rng() * (u1 - u0), v: top + rng() * (bottom - top) };
}

/**
 * 鉱脈の出現と期限切れ。view は「いま見えている、掘った範囲」を返す（出すときだけ呼ぶ）。
 * 使えなければ最前線のあたりに出す。
 */
export function updateFever(
  s: GameState,
  c: Content,
  rng: Rng,
  view?: () => FeverViewHint | null,
): "spawned" | "expired" | null {
  let result: "spawned" | "expired" | null = null;
  s.fever.active = s.fever.active.filter((f) => f.endsAt > s.now);
  if (s.fever.specials.length > 0)
    s.fever.specials = s.fever.specials.filter((f) => f.endsAt > s.now);
  if (s.fever.spot && s.fever.spot.expiresAt <= s.now) {
    s.fever.spot = null;
    result = "expired";
  }
  if (!s.fever.spot && s.now >= s.fever.nextSpawnAt) {
    const hint = view?.();
    const place = (hint && visiblePlace(s, c, rng, hint)) ?? frontierPlace(s, c, rng);
    s.fever.spot = { ...place, expiresAt: s.now + BALANCE.feverSpotLifetimeMs };
    scheduleNext(s, c, rng);
    result = "spawned";
  }
  return result;
}

/**
 * 時間つきのフィーバーを足す。同じ種類が効いていれば、新しく足さずに終わる時刻を延ばす（倍率は掛け合わせない）。
 */
function addTimed(s: GameState, kind: TimedKind, dur: number): void {
  let cur: ActiveFever | undefined;
  for (const f of s.fever.active) {
    if (f.kind === kind && f.endsAt > s.now && (!cur || f.endsAt > cur.endsAt)) cur = f;
  }
  if (cur) cur.endsAt += dur;
  else s.fever.active.push({ kind, endsAt: s.now + dur });
}

/** 工程スペシャルを足す。同じ工程が効いていれば、終わる時刻を延ばして大きいほうの倍率にする。 */
function addSpecial(s: GameState, stage: Stage, mul: number, dur: number): void {
  const cur = s.fever.specials.find((f) => f.stage === stage && f.endsAt > s.now);
  if (cur) {
    cur.endsAt += dur;
    cur.mul = Math.max(cur.mul, mul);
  } else s.fever.specials.push({ stage, mul, endsAt: s.now + dur });
}

/** 引いたもの（FeverOutcome のうち、その場で終わるラッキーと、時間つきのものを型で分ける）。 */
type Lucky = { kind: "lucky" };
type Timed = { kind: TimedKind } | Extract<FeverOutcome, { kind: "special" }>;

/**
 * 鉱脈から何が出るかを引く。工程スペシャルを引ける工程があれば 40% 鉱脈フィーバー・20% ドリルラッシュ・
 * 20% ラッキー・20% 工程スペシャル（工程は同じ確率で1つ）、無ければ 50% / 25% / 25%。
 */
function drawOutcome(s: GameState, c: Content, rng: Rng): Lucky | Timed {
  const candidates = specialCandidates(s, c);
  const r = rng();
  if (candidates.length === 0) {
    return { kind: r < 0.5 ? "frenzy" : r < 0.75 ? "drillRush" : "lucky" };
  }
  if (r < 0.8) return { kind: r < 0.4 ? "frenzy" : r < 0.6 ? "drillRush" : "lucky" };
  const i = Math.min(candidates.length - 1, Math.floor(rng() * candidates.length));
  const { stage, count } = candidates[i]!;
  return { kind: "special", stage, count, mul: specialMul(count) };
}

/** 引いた時間つきのものを効かせて、効果時間（ms）を返す。 */
function startTimed(s: GameState, c: Content, drawn: Timed): number {
  const durMul = mult(collectEffects(s, c), { kind: "feverDuration" });
  if (drawn.kind === "special") {
    const dur = BALANCE.specialDurationMs * durMul;
    addSpecial(s, drawn.stage, drawn.mul, dur);
    return dur;
  }
  const dur = DURATION_MS[drawn.kind] * durMul;
  addTimed(s, drawn.kind, dur);
  return dur;
}

/**
 * 鉱脈をつかまえる。ラッキーならその場でお金になる。時間つきのものを引いたら、feverComboChance の確率で
 * 次の鉱脈を早める（効果時間の 0.2〜0.6 倍後。遅くはしない）。
 */
export function claimFever(s: GameState, c: Content, rng: Rng): FeverClaim | null {
  if (!s.fever.spot) return null;
  s.fever.spot = null;
  s.stats.feversClaimed += 1;
  // 季節の鉱石（C13）：季節のあいだは、数回に1回、鉱脈から季節の鉱石も見つかる（乱数は使わない）
  const seasonOre = findSeasonOre(s, c);
  const before = comboCount(s);
  const drawn = drawOutcome(s, c, rng);
  if (drawn.kind === "lucky") {
    earn(s, Math.min(s.money * 0.15, computeRates(s, c).moneyPerSec * 900));
  } else {
    const dur = startTimed(s, c, drawn);
    if (rng() < BALANCE.feverComboChance) {
      const at = s.now + (0.2 + 0.4 * rng()) * dur;
      if (at < s.fever.nextSpawnAt) s.fever.nextSpawnAt = at;
    }
  }
  const combo = comboCount(s);
  const claim: FeverClaim = { ...drawn, combo, comboUp: combo >= 2 && combo > before };
  if (seasonOre !== null) claim.seasonOre = seasonOre;
  return claim;
}

/** 猫をなでたときのくじの、連打よけの記録（セーブには入れない。Game が持つ）。 */
export interface CatPetMemo {
  /** 最後にくじを引いた時刻（s.now）。 */
  rolledAt: number;
  /** この時刻まではくじを引かない（当たったあと）。 */
  readyAt: number;
}

export function newCatPetMemo(): CatPetMemo {
  return { rolledAt: Number.NEGATIVE_INFINITY, readyAt: Number.NEGATIVE_INFINITY };
}

/**
 * 猫をなでた（威嚇されていないとき）。ごく低い確率で短い鉱脈フィーバーを足し、当たったら true。
 * くじは rollGapMs に1回まで（その間のなでる分は引かない）、当たったら cooldownMs のあいだ引かない。
 * 鉱脈フィーバーが効いていれば、その終わりを延ばす（倍率は重ねない）。
 */
export function catPetFever(s: GameState, rng: Rng, memo: CatPetMemo): boolean {
  const cfg = BALANCE.catPetFever;
  if (s.now < memo.readyAt || s.now - memo.rolledAt < cfg.rollGapMs) return false;
  memo.rolledAt = s.now;
  if (rng() >= cfg.chance) return false;
  memo.readyAt = s.now + cfg.cooldownMs;
  addTimed(s, "frenzy", cfg.durationMs);
  return true;
}
