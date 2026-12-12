// 「実績」タブのいちばん上の「記録」（Ruling BC：プレイ時間と放置時間。純粋。DOM に触らない）。
import { t } from "../content";
import { formatJa } from "../core/numbers";
import type { GameState } from "../core/types";

export interface RecordRow {
  id: "play" | "away" | "awayEarned" | "awayLongest" | "runPlay" | "runAway";
  label: string;
  value: string;
}
export interface RecordList {
  title: string;
  rows: RecordRow[];
}

const MIN_MS = 60_000;

/**
 * 記録の時間：1時間からは「3時間5分」、1時間未満は「5分」（分は切り捨て）。
 * 1分に満たない（0 も）なら「1分未満」。
 */
export function recordTime(ms: number): string {
  if (!(Number.isFinite(ms) && ms >= MIN_MS)) return t("ui.records.underMinute");
  const min = Math.floor(ms / MIN_MS);
  if (min < 60) return t("ui.records.minutes", { m: min });
  return t("ui.records.time", { h: Math.floor(min / 60), m: min % 60 });
}

export function recordList(s: GameState): RecordList {
  const st = s.stats;
  const time = (id: RecordRow["id"], ms: number): RecordRow => ({
    id,
    label: t(`ui.records.${id}`),
    value: recordTime(ms),
  });
  return {
    title: t("ui.records.title"),
    rows: [
      time("play", st.playMs),
      time("away", st.awayMs),
      {
        id: "awayEarned",
        label: t("ui.records.awayEarned"),
        value: t("ui.moneyValue", { n: formatJa(st.awayEarned) }),
      },
      time("awayLongest", st.awayLongestMs),
      time("runPlay", st.runPlayMs),
      time("runAway", st.runAwayMs),
    ],
  };
}
