// 機械のティア（I2：同じ種類・同じ層の機械を10台まとめて改良型、改良型10台で上位型）。
// ゲームの数え方は「台数分」（改良型 = 10台分、上位型 = 100台分）。描画だけが機械の数を数える。
import { BALANCE } from "../content/balance";
import type { MachineInstance } from "./types";

export type Tier = 1 | 2 | 3;
/** まとめた先のティア。 */
export type MergeTier = 2 | 3;

/** 機械のティア（欄が無い・おかしい値なら 1）。 */
export function tierOf(m: Pick<MachineInstance, "tier">): Tier {
  return m.tier === 2 || m.tier === 3 ? m.tier : 1;
}

/** ティア t の機械1つが何台分か（1・10・100）。 */
export function tierUnits(t: Tier): number {
  return BALANCE.tierSize ** (t - 1);
}

/** 機械1つが何台分か。 */
export function unitsOf(m: Pick<MachineInstance, "tier">): number {
  return tierUnits(tierOf(m));
}

/** ティア t の機械1つの生産（ティア1の1台 = 1）：10台分 × 1.2、100台分 × 1.2²。 */
export function tierOutput(t: Tier): number {
  return tierUnits(t) * BALANCE.tierOutputBonus ** (t - 1);
}

/** ティア t の機械1つの電力（ティア1の1台 = 1）：10台分 × 0.8、100台分 × 0.8²。 */
export function tierPower(t: Tier): number {
  return tierUnits(t) * BALANCE.tierPowerMul ** (t - 1);
}
