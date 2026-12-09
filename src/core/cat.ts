import { BALANCE } from "../content";
import type { Content } from "../content";
import { collectEffects, isCatHappy, mult } from "./effects";
import type { GameState } from "./types";

const HOUR_MS = 3_600_000;

export function decayMood(s: GameState, c: Content, dtMs: number): void {
  if (!(dtMs > 0) || !Number.isFinite(dtMs)) return;
  const m = mult(collectEffects(s, c), { kind: "catMoodDecay" });
  const dec = (BALANCE.catMoodDecayPerHour * m * dtMs) / HOUR_MS;
  s.cat.mood = Math.max(0, s.cat.mood - dec);
}

/** lastFedAt <= 0 は未給餌（すぐ給餌できる）。 */
export function canFeed(s: GameState): boolean {
  return s.cat.lastFedAt <= 0 || s.now - s.cat.lastFedAt >= BALANCE.catFeedCooldownMs;
}

export function feedCat(s: GameState): boolean {
  if (!canFeed(s)) return false;
  s.cat.mood = Math.min(100, s.cat.mood + BALANCE.catFeedMood);
  s.cat.lastFedAt = s.now;
  return true;
}

export function accrueCatPoints(s: GameState, c: Content, dtMs: number): number {
  if (!(dtMs > 0) || !Number.isFinite(dtMs)) return 0;
  const hours = isCatHappy(s) ? BALANCE.catPointHoursHappy : BALANCE.catPointHoursSad;
  const rate = mult(collectEffects(s, c), { kind: "catPointRate" });
  s.cat.pointProgress += (dtMs / HOUR_MS / hours) * rate;
  const gained = Math.floor(s.cat.pointProgress);
  if (gained > 0) {
    s.cat.pointProgress -= gained;
    s.cat.points += gained;
  }
  return gained;
}

export function runAutoFeeder(s: GameState, c: Content): void {
  const stageOf = new Map(c.machines.map((m) => [m.id, m.stage]));
  if (!s.machines.some((m) => stageOf.get(m.type) === "cat")) return;
  feedCat(s);
}
