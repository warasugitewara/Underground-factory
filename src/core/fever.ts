import { BALANCE } from "../content";
import type { Content, Stage } from "../content";
import { comboCount, SPECIAL_STAGES } from "./combo";
import { unlockedLayers } from "./dig";
import { collectEffects, mult } from "./effects";
import { machineIndex } from "./machine-index";
import { computeRates, currentLayer } from "./rates";
import { findSeasonOre } from "./season";
import type { FeverClaim, FeverKind, FeverOutcome, FeverViewHint, GameState, Rng } from "./types";

const DURATION_MS: Record<"frenzy" | "drillRush", number> = {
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

function spotPlace(
  s: GameState,
  c: Content,
  rng: Rng,
  hint: FeverViewHint | null,
): { layer: string; u: number; v: number } {
  const dug = new Set(unlockedLayers(s, c).map((l) => l.id));
  const usable = (hint?.layers ?? []).filter((h) => dug.has(h.layer) && h.v1 > h.v0);
  if (hint && usable.length > 0 && hint.u1 >= hint.u0) {
    const total = usable.reduce((a, h) => a + (h.v1 - h.v0), 0);
    for (let i = 0; i < PLACE_TRIES; i++) {
      // 見えている縦の長さに比例して層を選ぶ
      let r = rng() * total;
      let pick = usable[usable.length - 1]!;
      for (const h of usable) {
        r -= h.v1 - h.v0;
        if (r < 0) {
          pick = h;
          break;
        }
      }
      const v = pick.v0 + rng() * (pick.v1 - pick.v0);
      // その高さで避ける箱を除いた横の範囲から選ぶ
      const cut = (hint.avoid ?? [])
        .filter((b) => b.layer === pick.layer && v >= b.v0 && v <= b.v1)
        .map((b): Interval => [b.u0, b.u1]);
      const free = subtract(hint.u0, hint.u1, cut);
      const width = free.reduce((a, [x, y]) => a + (y - x), 0);
      if (width <= 0) continue;
      let w = rng() * width;
      for (const [x, y] of free) {
        if (w <= y - x) return { layer: pick.layer, u: x + w, v };
        w -= y - x;
      }
      const [x, y] = free[free.length - 1]!;
      return { layer: pick.layer, u: (x + y) / 2, v };
    }
  }
  // 最前線のあたり（いま掘っている層の、最前線より上。左端の縦穴と岩は避ける）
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
    s.fever.spot = {
      ...spotPlace(s, c, rng, view?.() ?? null),
      expiresAt: s.now + BALANCE.feverSpotLifetimeMs,
    };
    scheduleNext(s, c, rng);
    result = "spawned";
  }
  return result;
}

/**
 * 時間つきのフィーバーを足す。同じ種類（工程スペシャルは同じ工程）が効いていれば、新しく足さずに
 * 終わる時刻を延ばす（倍率は掛け合わせない。工程スペシャルは大きいほうの倍率）。
 */
function addTimed(
  s: GameState,
  add: { kind: "frenzy" | "drillRush" } | { kind: "special"; stage: Stage; mul: number },
  dur: number,
): void {
  if (add.kind === "special") {
    const cur = s.fever.specials.find((f) => f.stage === add.stage && f.endsAt > s.now);
    if (cur) {
      cur.endsAt += dur;
      cur.mul = Math.max(cur.mul, add.mul);
    } else s.fever.specials.push({ stage: add.stage, mul: add.mul, endsAt: s.now + dur });
    return;
  }
  let cur: { endsAt: number } | undefined;
  for (const f of s.fever.active) {
    if (f.kind === add.kind && f.endsAt > s.now && (!cur || f.endsAt > cur.endsAt)) cur = f;
  }
  if (cur) cur.endsAt += dur;
  else s.fever.active.push({ kind: add.kind, endsAt: s.now + dur });
}

/**
 * 鉱脈をつかまえる。工程スペシャルを引ける工程があれば 40% 鉱脈フィーバー・20% ドリルラッシュ・
 * 20% ラッキー・20% 工程スペシャル、無ければ 50% / 25% / 25%。時間つきのものを引いたら、
 * feverComboChance の確率で次の鉱脈を早める（効果時間の 0.2〜0.6 倍後。遅くはしない）。
 */
export function claimFever(s: GameState, c: Content, rng: Rng): FeverClaim | null {
  if (!s.fever.spot) return null;
  s.fever.spot = null;
  s.stats.feversClaimed += 1;
  // 季節の鉱石（C13）：季節のあいだは、数回に1回、鉱脈から季節の鉱石も見つかる（乱数は使わない）
  const seasonOre = findSeasonOre(s, c);
  const before = comboCount(s);
  const candidates = specialCandidates(s, c);
  const r = rng();
  let kind: FeverKind | "special";
  if (candidates.length > 0) {
    kind = r < 0.4 ? "frenzy" : r < 0.6 ? "drillRush" : r < 0.8 ? "lucky" : "special";
  } else kind = r < 0.5 ? "frenzy" : r < 0.75 ? "drillRush" : "lucky";
  const done = (claim: FeverOutcome): FeverClaim => {
    const combo = comboCount(s);
    const out: FeverClaim = { ...claim, combo, comboUp: combo >= 2 && combo > before };
    if (seasonOre !== null) out.seasonOre = seasonOre;
    return out;
  };
  if (kind === "lucky") {
    const gain = Math.min(s.money * 0.15, computeRates(s, c).moneyPerSec * 900);
    s.money += gain;
    s.earnedThisRun += gain;
    s.earnedAllTime += gain;
    return done({ kind });
  }
  const durMul = mult(collectEffects(s, c), { kind: "feverDuration" });
  let dur: number;
  let claim: FeverOutcome;
  if (kind === "special") {
    const pick =
      candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))]!;
    const mul = specialMul(pick.count);
    dur = BALANCE.specialDurationMs * durMul;
    addTimed(s, { kind, stage: pick.stage, mul }, dur);
    claim = { kind, stage: pick.stage, count: pick.count, mul };
  } else {
    dur = DURATION_MS[kind] * durMul;
    addTimed(s, { kind }, dur);
    claim = { kind };
  }
  if (rng() < BALANCE.feverComboChance) {
    const at = s.now + (0.2 + 0.4 * rng()) * dur;
    if (at < s.fever.nextSpawnAt) s.fever.nextSpawnAt = at;
  }
  return done(claim);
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
  addTimed(s, { kind: "frenzy" }, cfg.durationMs);
  return true;
}
