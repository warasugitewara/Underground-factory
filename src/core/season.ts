// 季節の鉱石（C13）。季節は実際の日付で決まる。ゲームの時計 s.now（実時間のミリ秒）を、その端末の暦で読む
// （テストでは s.now に好きな日付を入れれば、その日の季節になる）。
import { BALANCE } from "../content";
import type { Content, SeasonDef } from "../content";
import type { GameState } from "./types";

/** 月日を 1 つの数に（1月7日 → 107）。 */
const md = (m: number, d: number) => m * 100 + d;

/** 時刻 now（ミリ秒）の、その端末の暦での季節（季節でなければ null）。 */
export function seasonAt(c: Content, now: number): SeasonDef | null {
  if (!Number.isFinite(now)) return null;
  const date = new Date(now);
  const today = md(date.getMonth() + 1, date.getDate());
  for (const def of c.seasons) {
    const from = md(...def.from);
    const to = md(...def.to);
    const inside = from <= to ? today >= from && today <= to : today >= from || today <= to;
    if (inside) return def;
  }
  return null;
}

/** いま効いている季節。深さが BALANCE.season.depth に届くまでは季節にならない。 */
export function activeSeason(s: GameState, c: Content): SeasonDef | null {
  if (!(s.depth >= BALANCE.season.depth)) return null;
  return seasonAt(c, s.now);
}

/** 見つけた季節の鉱石のうち、いまの中身にあるものの数（全体の生産の上乗せに使う）。 */
export function seasonOreCount(s: GameState, c: Content): number {
  if (s.seasons.found.length === 0) return 0;
  let n = 0;
  for (const def of c.seasons) for (const id of def.ores) if (s.seasons.found.includes(id)) n++;
  return n;
}

/** その季節の鉱石のうち、見つけた数。 */
export function seasonFound(s: GameState, def: SeasonDef): number {
  return def.ores.filter((id) => s.seasons.found.includes(id)).length;
}

/**
 * 鉱脈をつかまえたときに呼ぶ。季節のあいだで、その季節にまだ見つけていない鉱石があれば進みを1つ足し、
 * BALANCE.season.oreEvery 回ごとに鉱石を1つ見つける（乱数は使わない）。見つけた鉱石の id を返す。
 */
export function findSeasonOre(s: GameState, c: Content): string | null {
  const def = activeSeason(s, c);
  if (!def) return null;
  const next = def.ores.find((id) => !s.seasons.found.includes(id));
  if (next === undefined) return null;
  s.seasons.progress += 1;
  if (s.seasons.progress < BALANCE.season.oreEvery) return null;
  s.seasons.progress = 0;
  s.seasons.found.push(next);
  return next;
}
