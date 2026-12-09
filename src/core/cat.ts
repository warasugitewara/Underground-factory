import { BALANCE } from "../content";
import type { Content } from "../content";
import { collectEffects, isCatHappy, mult } from "./effects";
import type { GameState, Rng } from "./types";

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

/** 浮動小数の足し算で 0.99999… になっても1点として数えるための余裕。 */
const POINT_EPS = 1e-9;

/** 進み具合 progress（ポイント単位）を足し、1に届いた分を猫ポイントにする。増えたポイント数を返す。 */
export function addPointProgress(s: GameState, progress: number): number {
  if (progress > 0 && Number.isFinite(progress)) s.cat.pointProgress += progress;
  const gained = Math.floor(s.cat.pointProgress + POINT_EPS);
  if (gained > 0) {
    s.cat.pointProgress = Math.max(0, s.cat.pointProgress - gained);
    s.cat.points += gained;
  }
  return gained;
}

function pointRate(s: GameState, c: Content): number {
  return mult(collectEffects(s, c), { kind: "catPointRate" });
}

/** 餌をあげる。機嫌が上がり、猫ポイントが少し貯まる（catFeedPointProgress × 貯まる速さ）。 */
export function feedCat(s: GameState, c: Content): boolean {
  if (!canFeed(s)) return false;
  s.cat.mood = Math.min(100, s.cat.mood + BALANCE.catFeedMood);
  s.cat.lastFedAt = s.now;
  addPointProgress(s, BALANCE.catFeedPointProgress * pointRate(s, c));
  return true;
}

/** 次の猫ポイントまで、あと何回の餌か（時間で貯まる分は数えない）。 */
export function feedsToNextPoint(s: GameState, c: Content): number {
  const per = BALANCE.catFeedPointProgress * pointRate(s, c);
  if (!(per > 0)) return Infinity;
  return Math.max(1, Math.ceil((1 - s.cat.pointProgress) / per - POINT_EPS));
}

export function accrueCatPoints(s: GameState, c: Content, dtMs: number): number {
  if (!(dtMs > 0) || !Number.isFinite(dtMs)) return 0;
  const hours = isCatHappy(s) ? BALANCE.catPointHoursHappy : BALANCE.catPointHoursSad;
  return addPointProgress(s, (dtMs / HOUR_MS / hours) * pointRate(s, c));
}

export function hasAutoFeeder(s: GameState, c: Content): boolean {
  const stageOf = new Map(c.machines.map((m) => [m.id, m.stage]));
  return s.machines.some((m) => stageOf.get(m.type) === "cat");
}

/** 自動給餌機があれば餌をあげる。増えた猫ポイント数を返す。 */
export function runAutoFeeder(s: GameState, c: Content): number {
  if (!hasAutoFeeder(s, c)) return 0;
  const before = s.cat.points;
  feedCat(s, c);
  return s.cat.points - before;
}

/**
 * 機嫌が良い猫は、ときどき何かを見つけてくる（お金 = max(最低額, 収入×N秒)。稼ぎの累計にも入る）。
 * 予定の時刻に機嫌が悪ければ何も見つけず、次の予定を立て直す。持ってきた額を返す（無ければ 0）。
 * オフラインの反映では呼ばない（予定はオフラインの分だけ後ろへずらす）。
 */
export function updateCatFind(s: GameState, moneyPerSec: number, rng: Rng): number {
  if (s.now < s.cat.nextFindAt) return 0;
  const [lo, hi] = BALANCE.catFindIntervalMs;
  s.cat.nextFindAt = s.now + lo + rng() * (hi - lo);
  if (!isCatHappy(s)) return 0;
  const income = Number.isFinite(moneyPerSec) && moneyPerSec > 0 ? moneyPerSec : 0;
  const gain = Math.max(BALANCE.catFindMinMoney, income * BALANCE.catFindIncomeSec);
  s.money += gain;
  s.earnedThisRun += gain;
  s.earnedAllTime += gain;
  return gain;
}
