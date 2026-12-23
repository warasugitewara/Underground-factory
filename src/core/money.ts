import type { GameState } from "./types";

/**
 * gain を稼ぐ：持っているお金と、稼いだ額の2つの累計（この移転の分・全部の分）をいつも一緒に足す。
 * 払うときは money だけを引く（累計は減らない。設計図の枚数は earnedAllTime で決まる）。
 */
export function earn(s: GameState, gain: number): void {
  s.money += gain;
  s.earnedThisRun += gain;
  s.earnedAllTime += gain;
}
