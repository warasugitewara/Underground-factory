// ショップの「実績」タブの中身（純粋。DOM に触らない）。
import { BALANCE, t } from "../content";
import type { AchievementDef, Content } from "../content";
import { formatJa } from "../core/numbers";
import type { GameState } from "../core/types";

export interface AchievementRow {
  id: string;
  name: string;
  /** 取り方（まだのものも隠さない：目標になるように）。 */
  desc: string;
  done: boolean;
  /** まだの実績の進み具合（「12/50台」）。数で測れない・目標が1のものは null。 */
  progress: string | null;
}
export interface AchievementList {
  /** 「実績 3/33・1つにつき全体の生産 +1%（いま +3%）」 */
  header: string;
  done: number;
  total: number;
  /** content の並び（種類ごと）のまま。 */
  rows: AchievementRow[];
}

const HOUR_MS = 3_600_000;

/** 数える数（100未満は小数を出さない）。 */
const whole = (n: number) => (n < 100 ? String(Math.max(0, Math.floor(n))) : formatJa(n));
/** 目標は切りのよい数なので、末尾の 0 を落とす（「1.00万」→「1万」）。 */
const round = (text: string) => text.replace(/(\.\d*?)0+(?!\d)/, "$1").replace(/\.(?!\d)/, "");
/** 時間（0.1時間きざみ、切り捨て）。 */
const hours = (ms: number) => String(Math.floor((ms / HOUR_MS) * 10) / 10);

function progress(goal: NonNullable<AchievementDef["goal"]>, s: GameState): string | null {
  if (goal.need <= 1) return null;
  // まだ記録されていない達成（次のティックで付く）でも目標を超えて見せない
  const have = Math.min(goal.value(s), goal.need);
  const fmt = goal.unit === "playMs" ? hours : whole;
  return t(`ui.ach.progress.${goal.unit}`, { have: fmt(have), need: round(fmt(goal.need)) });
}

export function achievementList(s: GameState, c: Content): AchievementList {
  const got = new Set(s.achievements);
  const rows = c.achievements.map((a): AchievementRow => {
    const done = got.has(a.id);
    return {
      id: a.id,
      name: t(a.nameKey),
      desc: t(a.descKey),
      done,
      progress: done || !a.goal ? null : progress(a.goal, s),
    };
  });
  const done = rows.filter((r) => r.done).length;
  return {
    header: t("ui.ach.header", {
      n: done,
      total: rows.length,
      each: achievementPct(1),
      // 効果（core/effects）と同じく、持っている実績の数で
      pct: achievementPct(s.achievements.length),
    }),
    done,
    total: rows.length,
    rows,
  };
}

/** 実績 n 個ぶんの全体の生産の上乗せ（%）。 */
export function achievementPct(n: number): number {
  return Math.round(BALANCE.achievementBonus * 100 * n);
}
