import { BALANCE } from "../content";
import type { Content } from "../content";
import { accrueCatPoints, runAutoFeeder } from "./cat";
import { advanceDepth } from "./dig";
import { collectEffects, mult } from "./effects";
import { computeRates } from "./rates";
import type { GameState } from "./types";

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
  if (applied > 0) {
    // 収入計算にフィーバーは含めない（定常レート）。効果中のものは期限が残っていれば戻す。
    keptFevers = s.fever.active;
    s.fever.active = [];
    const startDepth = s.depth;
    const startMood = s.cat.mood;
    const stageOf = new Map(c.machines.map((m) => [m.id, m.stage]));
    const feeder = s.machines.some((m) => stageOf.get(m.type) === "cat");
    const decayPerMs =
      (BALANCE.catMoodDecayPerHour * mult(collectEffects(s, c), { kind: "catMoodDecay" })) /
      HOUR_MS;

    const segment = (ms: number) => {
      if (!(ms > 0)) return;
      const sec = ms / 1000;
      const r = computeRates(s, c);
      const gain = r.moneyPerSec * sec;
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
      runAutoFeeder(s, c);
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
  s.now += elapsed;
  s.fever.active = keptFevers.filter((f) => f.endsAt > s.now);
  s.savedAt = s.now;
  return report;
}
