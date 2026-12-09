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

function spotPlace(
  s: GameState,
  c: Content,
  rng: Rng,
  hint: FeverViewHint | null,
): { layer: string; u: number; v: number } {
  const dug = new Set(unlockedLayers(s, c).map((l) => l.id));
  const usable = (hint?.layers ?? []).filter((h) => dug.has(h.layer) && h.v1 > h.v0);
  if (hint && usable.length > 0 && hint.u1 >= hint.u0) {
    // 見えている縦の長さに比例して層を選ぶ
    const total = usable.reduce((a, h) => a + (h.v1 - h.v0), 0);
    let r = rng() * total;
    let pick = usable[usable.length - 1]!;
    for (const h of usable) {
      r -= h.v1 - h.v0;
      if (r < 0) {
        pick = h;
        break;
      }
    }
    return {
      layer: pick.layer,
      u: hint.u0 + rng() * (hint.u1 - hint.u0),
      v: pick.v0 + rng() * (pick.v1 - pick.v0),
    };
  }
  // 最前線のあたり（いま掘っている層の、最前線より上）
  const layer = currentLayer(s.depth, c);
  const span = layer.endDepth - layer.startDepth;
  const f = Number.isFinite(span) && span > 0 ? (s.depth - layer.startDepth) / span : 0.5;
  const bottom = Math.min(1, Math.max(0, f));
  const top = Math.max(0, bottom - FRONTIER_BAND);
  return { layer: layer.id, u: rng(), v: top + rng() * (bottom - top) };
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
