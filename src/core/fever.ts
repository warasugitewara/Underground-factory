import { BALANCE } from "../content";
import type { Content } from "../content";
import { unlockedLayers } from "./dig";
import { collectEffects, mult } from "./effects";
import { computeRates, currentLayer } from "./rates";
import type { FeverKind, FeverViewHint, GameState, Rng } from "./types";

const DURATION_MS: Record<"frenzy" | "drillRush", number> = {
  frenzy: 60_000,
  drillRush: 15_000,
};

function scheduleNext(s: GameState, rng: Rng): void {
  const [lo, hi] = BALANCE.feverIntervalMs;
  s.fever.nextSpawnAt = s.now + lo + rng() * (hi - lo);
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
  if (s.fever.spot && s.fever.spot.expiresAt <= s.now) {
    s.fever.spot = null;
    result = "expired";
  }
  if (!s.fever.spot && s.now >= s.fever.nextSpawnAt) {
    s.fever.spot = {
      ...spotPlace(s, c, rng, view?.() ?? null),
      expiresAt: s.now + BALANCE.feverSpotLifetimeMs,
    };
    scheduleNext(s, rng);
    result = "spawned";
  }
  return result;
}

export function claimFever(s: GameState, c: Content, rng: Rng): FeverKind | null {
  if (!s.fever.spot) return null;
  s.fever.spot = null;
  s.stats.feversClaimed += 1;
  const r = rng();
  const kind: FeverKind = r < 0.5 ? "frenzy" : r < 0.75 ? "drillRush" : "lucky";
  if (kind === "lucky") {
    const gain = Math.min(s.money * 0.15, computeRates(s, c).moneyPerSec * 900);
    s.money += gain;
    s.earnedThisRun += gain;
    s.earnedAllTime += gain;
  } else {
    const dur = DURATION_MS[kind] * mult(collectEffects(s, c), { kind: "feverDuration" });
    s.fever.active.push({ kind, endsAt: s.now + dur });
  }
  return kind;
}
