// 地上の一日（昼夜と日付）。24 分で一日（ゲームの 1 時間＝実際の 1 分）。
// 時刻は「遊んだ時間＋留守の時間」（stats.playMs + stats.awayMs）から出す。セーブの形は変えず、
// 閉じているあいだも日が進む（awayMs は上限で切る前の実時間）。移転しても日付は続き、
// はじめからやり直すと 1 日目の朝に戻る。ゲームの数字には関わらない（地上の見た目と表示だけ）。
import type { GameState } from "./types";

/** 一日の長さ（実際の時間）。 */
export const DAY_MS = 24 * 60_000;
/** ゲームの 1 時間（実際の 1 分）。 */
export const GAME_HOUR_MS = DAY_MS / 24;
/** ゲームの 1 分（実際の 1 秒）。 */
const GAME_MINUTE_MS = GAME_HOUR_MS / 60;
/** はじめたときの時刻（時）。最初の画面が明るい朝になるように。 */
export const START_HOUR = 7;

export type DayPeriod = "morning" | "day" | "evening" | "night";

export interface WorldClock {
  /** 何日目か（1 から）。 */
  day: number;
  /** 0..23 */
  hour: number;
  /** 0..59 */
  minute: number;
  /** 一日のうちの時刻（0 以上 24 未満の小数。空の色や太陽の位置に使う）。 */
  hours: number;
  period: DayPeriod;
}

/** 地上の時計の経過時間（遊んだ時間＋留守の時間）。 */
export function worldMs(s: GameState): number {
  const ms = s.stats.playMs + s.stats.awayMs;
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

/** 朝 5〜10 時、昼 10〜16 時、夕方 16〜19 時、夜 19〜5 時。 */
export function periodOf(hours: number): DayPeriod {
  if (hours >= 5 && hours < 10) return "morning";
  if (hours >= 10 && hours < 16) return "day";
  if (hours >= 16 && hours < 19) return "evening";
  return "night";
}

export function clockAt(ms: number): WorldClock {
  const elapsed = Number.isFinite(ms) && ms > 0 ? ms : 0;
  const total = elapsed + START_HOUR * GAME_HOUR_MS;
  const days = Math.floor(total / DAY_MS);
  const inDay = Math.min(DAY_MS - 1, Math.max(0, total - days * DAY_MS));
  // 分は整数で数える（小数の時刻から割り戻すと 21:05 が 21:04 になることがある）
  const minuteOfDay = Math.floor(inDay / GAME_MINUTE_MS);
  const hours = inDay / GAME_HOUR_MS;
  return {
    day: days + 1,
    hour: Math.floor(minuteOfDay / 60),
    minute: minuteOfDay % 60,
    hours,
    period: periodOf(hours),
  };
}

export function clockOf(s: GameState): WorldClock {
  return clockAt(worldMs(s));
}

/** 「14:05」 */
export function formatClock(c: WorldClock): string {
  return `${String(c.hour).padStart(2, "0")}:${String(c.minute).padStart(2, "0")}`;
}

const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

/** c 時を中心に、前後 width 時間でなめらかに 1 → 0 になる山。 */
const bump = (h: number, c: number, width: number) => 1 - smooth(Math.abs(h - c) / width);

export interface SkyLight {
  /** 昼の空の濃さ（0＝夜、1＝昼）。5〜7 時で明けて、17〜19 時で暮れる。 */
  day: number;
  /** 朝焼け・夕焼けの濃さ（6 時と 18 時がいちばん濃い）。 */
  glow: number;
}

export function skyAt(hours: number): SkyLight {
  const h = ((hours % 24) + 24) % 24;
  let day = 0;
  if (h >= 7 && h <= 17) day = 1;
  else if (h > 5 && h < 7) day = smooth((h - 5) / 2);
  else if (h > 17 && h < 19) day = 1 - smooth((h - 17) / 2);
  const glow = Math.max(bump(h, 6, 1.5), bump(h, 18, 1.5));
  return { day, glow };
}

export interface Arc {
  /** 0..1：左の地平線から右の地平線まで（外は地平線の下で見えない）。 */
  p: number;
  /** 0..1：高さ（地平線で 0、真ん中で 1）。 */
  alt: number;
  visible: boolean;
}

/** 空を渡るもの：from 時に左から出て、12 時間で右へ沈む（少し早めに出て、少し遅めに沈む）。 */
function arc(hours: number, from: number): Arc {
  const h = (((hours - from) % 24) + 24) % 24;
  // 地平線の下にいる時間（12..24）は、出る前（負）と沈んだ後に分ける
  const p = (h > 18 ? h - 24 : h) / 12;
  const visible = p > -0.06 && p < 1.06;
  return {
    p,
    alt: visible ? Math.max(0, Math.sin(Math.PI * Math.max(0, Math.min(1, p)))) : 0,
    visible,
  };
}

/** 太陽：6 時に出て 18 時に沈む。 */
export const sunAt = (hours: number): Arc => arc(hours, 6);
/** 月：18 時に出て 6 時に沈む。 */
export const moonAt = (hours: number): Arc => arc(hours, 18);
