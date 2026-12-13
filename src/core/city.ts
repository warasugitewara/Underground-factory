// 工場都市（Ruling AW）：2周目（移転1回）から、5段階の建物にお金を注ぎ込む。特典は移転しても残る。
// 純粋（時計・乱数・DOM に触らない）。
import type { CityStageDef, Content, Effect } from "../content";
import type { GameState } from "./types";

/** 都市を出すか（移転を1回したあと。一度建て始めたら、そのあとも出す）。 */
export function cityUnlocked(s: GameState): boolean {
  return s.stats.relocations >= 1 || s.city.built > 0 || s.city.poured > 0;
}

/** いま建てている段階（0 から。全部建てたら null）。 */
export function currentCityStage(s: GameState, c: Content): number | null {
  return s.city.built < c.city.length ? s.city.built : null;
}

/** いまの段階の残り（全部建てたら 0）。 */
export function cityRemaining(s: GameState, c: Content): number {
  const i = currentCityStage(s, c);
  if (i === null) return 0;
  return Math.max(0, c.city[i]!.cost - s.city.poured);
}

/** 都市を全部建てたか。 */
export function cityComplete(s: GameState, c: Content): boolean {
  return c.city.length > 0 && s.city.built >= c.city.length;
}

/** 完成した段階の特典（effects.ts が集める。移転しても残る）。 */
export function cityEffects(s: GameState, c: Content): Effect[] {
  const out: Effect[] = [];
  const built: CityStageDef[] = c.city.slice(0, Math.max(0, Math.floor(s.city.built)));
  for (const d of built) out.push(...d.effects);
  return out;
}

export interface PourResult {
  /** 注ぎ込んだお金。 */
  poured: number;
  /** この注ぎ込みで完成した段階（0 から）。無ければ null。 */
  completed: number | null;
  /** この注ぎ込みで都市が全部完成した（クリア）。 */
  cleared: boolean;
}

/**
 * お金を amount だけ、いま建てている段階に注ぎ込む。持っているお金と残りより多くは入れない。
 * 残りに届けば完成して次の段階が開く（注ぎ込みは段階をまたがない：あまりは入れない）。
 * 最後の段階が完成したらクリアを記録する。何もしなかったら null。
 */
export function pourCity(s: GameState, c: Content, amount: number): PourResult | null {
  if (!cityUnlocked(s)) return null;
  const i = currentCityStage(s, c);
  if (i === null) return null;
  const left = cityRemaining(s, c);
  // 残りが無い（読み込んだ値がちょうど値段だった）なら、払わずに完成させる
  const amt = left > 0 ? Math.min(amount, s.money, left) : 0;
  if (left > 0 && (!(amt > 0) || !Number.isFinite(amt))) return null;
  s.money -= amt;
  s.city.poured += amt;
  let completed: number | null = null;
  let cleared = false;
  if (amt >= left || s.city.poured >= c.city[i]!.cost) {
    s.city.built = i + 1;
    s.city.poured = 0;
    completed = i;
    if (s.city.built >= c.city.length) cleared = recordCityClear(s);
  }
  return { poured: amt, completed, cleared };
}

/**
 * 都市の完成を記録する：はじめての完成ならそのときの全体のプレイ時間を残し（true を返す）、
 * いちばん短い記録は短いほうを残す。2回目からは false（「完成！」は1度だけ出す）。
 */
export function recordCityClear(s: GameState): boolean {
  const at = s.stats.playMs;
  const first = s.city.clearedAtPlayMs === null;
  if (first) s.city.clearedAtPlayMs = at;
  if (s.city.bestClearMs === null || at < s.city.bestClearMs) s.city.bestClearMs = at;
  return first;
}
