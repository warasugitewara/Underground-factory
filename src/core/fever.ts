import { BALANCE } from "../content";
import type { Content } from "../content";
import { unlockedLayers } from "./dig";
import { collectEffects, mult } from "./effects";
import { computeRates } from "./rates";
import type { FeverKind, GameState, Rng } from "./types";

const DURATION_MS: Record<"frenzy" | "drillRush", number> = {
  frenzy: 60_000,
  drillRush: 15_000,
};

function scheduleNext(s: GameState, rng: Rng): void {
  const [lo, hi] = BALANCE.feverIntervalMs;
  s.fever.nextSpawnAt = s.now + lo + rng() * (hi - lo);
}

export function updateFever(s: GameState, c: Content, rng: Rng): "spawned" | "expired" | null {
  let result: "spawned" | "expired" | null = null;
  s.fever.active = s.fever.active.filter((f) => f.endsAt > s.now);
  if (s.fever.spot && s.fever.spot.expiresAt <= s.now) {
    s.fever.spot = null;
    result = "expired";
  }
  if (!s.fever.spot && s.now >= s.fever.nextSpawnAt) {
    const layers = unlockedLayers(s, c);
    const layer = layers[Math.min(layers.length - 1, Math.floor(rng() * layers.length))]!;
    s.fever.spot = {
      layer: layer.id,
      u: rng(),
      v: rng(),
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
