import { BALANCE } from "../content";
import type { Content } from "../content";
import { accrueCatPoints, addPointProgress, hasAutoFeeder } from "./cat";
import { runCraft } from "./craft";
import { advanceDepth } from "./dig";
import { collectEffects, mult } from "./effects";
import { computeRates } from "./rates";
import type { GameState } from "./types";
import { feedWorms } from "./worm";

const HOUR_MS = 3_600_000;

export interface OfflineReport {
  elapsedMs: number;
  appliedMs: number;
  money: number;
  meters: number;
  catPoints: number;
  newLayers: string[];
  catFellAsleep: boolean;
}

/**
 * 自動給餌機が留守のあいだにあげる餌（クールダウンごとに1回、[s.now, s.now + ms) の間）。
 * 機嫌はそのあと呼び出し側でまとめて扱う。増えた猫ポイント数を返す。
 */
function feedWhileAway(s: GameState, c: Content, ms: number): number {
  const cd = BALANCE.catFeedCooldownMs;
  const first = s.cat.lastFedAt > 0 ? Math.max(s.now, s.cat.lastFedAt + cd) : s.now;
  const end = s.now + ms;
  if (!(first < end)) return 0;
  const feeds = Math.floor((end - first - 1e-9) / cd) + 1;
  s.cat.mood = Math.min(100, s.cat.mood + BALANCE.catFeedMood * feeds);
  s.cat.lastFedAt = first + (feeds - 1) * cd;
  const rate = mult(collectEffects(s, c), { kind: "catPointRate" });
  return addPointProgress(s, feeds * BALANCE.catFeedPointProgress * rate);
}

export function offlineCapMs(s: GameState, c: Content): number {
  return BALANCE.offlineCapHours * HOUR_MS * mult(collectEffects(s, c), { kind: "offlineCap" });
}

/**
 * 閉じていた時間をまとめて反映する（定常レート × 時間）。
 * - オフライン中はフィーバーを出さず、収入にも含めない。効果中のフィーバーは期限が残る分だけ戻す（スポットは updateFever が処理）。
 * - 猫ボーナスは機嫌がしきい値を下回る時刻で区間を分ける。自動給餌機があれば全期間ハッピー扱い。
 */
export function applyOffline(s: GameState, c: Content, elapsedMs: number): OfflineReport {
  const elapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const applied = Math.min(elapsed, offlineCapMs(s, c));
  const report: OfflineReport = {
    elapsedMs: elapsed,
    appliedMs: applied,
    money: 0,
    meters: 0,
    catPoints: 0,
    newLayers: [],
    catFellAsleep: false,
  };
  let keptFevers = s.fever.active;
  let keptSpecials = s.fever.specials;
  if (applied > 0) {
    // 収入計算にフィーバーは含めない（定常レート）。効果中のものは期限が残っていれば戻す。
    keptFevers = s.fever.active;
    keptSpecials = s.fever.specials;
    s.fever.active = [];
    s.fever.specials = [];
    const startDepth = s.depth;
    const startMood = s.cat.mood;
    const feeder = hasAutoFeeder(s, c);
    const decayPerMs =
      (BALANCE.catMoodDecayPerHour * mult(collectEffects(s, c), { kind: "catMoodDecay" })) /
      HOUR_MS;

    const segment = (ms: number) => {
      if (!(ms > 0)) return;
      const sec = ms / 1000;
      const r = computeRates(s, c);
      let gain = r.moneyPerSec * sec;
      // 留守中も部品を作り（使った延べ棒は売らない）、ワームは吸う（新しくは出ない）
      gain -= runCraft(s, c, r, sec);
      gain -= feedWorms(s, gain);
      s.money += gain;
      s.earnedThisRun += gain;
      s.earnedAllTime += gain;
      report.money += gain;
      let flow = 0;
      for (const l of r.lines) flow += l.ore + l.ingot;
      s.oreMinedAllTime += flow * sec;
      report.newLayers.push(...advanceDepth(s, c, r.digPower * sec));
      report.catPoints += accrueCatPoints(s, c, ms);
    };

    if (feeder) {
      report.catPoints += feedWhileAway(s, c, applied);
      s.cat.mood = Math.max(s.cat.mood, BALANCE.catBonusThreshold);
      segment(applied);
    } else {
      let happyMs = 0;
      if (s.cat.mood >= BALANCE.catBonusThreshold) {
        happyMs =
          decayPerMs > 0
            ? Math.min(applied, (s.cat.mood - BALANCE.catBonusThreshold) / decayPerMs)
            : applied;
      }
      const sadMs = applied - happyMs;
      segment(happyMs);
      s.cat.mood = Math.max(0, s.cat.mood - decayPerMs * happyMs);
      if (sadMs > 0) {
        s.cat.mood = Math.min(s.cat.mood, BALANCE.catBonusThreshold - 1e-9);
        segment(sadMs);
        s.cat.mood = Math.max(0, s.cat.mood - decayPerMs * sadMs);
      }
      report.catFellAsleep = startMood > 0 && s.cat.mood <= 0;
    }
    report.meters = s.depth - startDepth;
  }
  // 放置の記録（Ruling BC）：上限で切る前の、実際に閉じていた時間
  s.stats.awayMs += elapsed;
  s.stats.runAwayMs += elapsed;
  s.stats.awayLongestMs = Math.max(s.stats.awayLongestMs, elapsed);
  s.stats.awayEarned += report.money;
  s.now += elapsed;
  // 猫が見つけてくるのは遊んでいるあいだだけ。予定は留守の分だけ後ろへずらす
  s.cat.nextFindAt += elapsed;
  s.fever.active = keptFevers.filter((f) => f.endsAt > s.now);
  s.fever.specials = keptSpecials.filter((f) => f.endsAt > s.now);
  s.savedAt = s.now;
  return report;
}
