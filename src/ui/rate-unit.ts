// 速さの表示の単位（/秒 か /時）。プレイヤーの声「◯/時より◯/秒がいい」から、既定は /秒。
// 遊び方の好みなので、まとめ買いの数と同じくセーブには入れず、この端末の localStorage に覚えておく。
// 表示だけの設定なので、いまの単位はこのモジュールが持つ（言葉の t() と同じく、表示の関数が読む）。

import { defaultStore, readPref, writePref, type Store } from "./device-prefs";

export type RateUnit = "sec" | "hour";
export const RATE_UNITS: readonly RateUnit[] = ["sec", "hour"];
export const RATE_UNIT_KEY = "ugf.ui.rateUnit";

let current: RateUnit = "sec";

/** いまの単位。 */
export function rateUnit(): RateUnit {
  return current;
}

/** 単位を変える（覚えておくのは saveRateUnit）。 */
export function setRateUnit(unit: RateUnit): void {
  current = unit;
}

export function loadRateUnit(store: Store | undefined = defaultStore()): RateUnit {
  const text = readPref(RATE_UNIT_KEY, store);
  return RATE_UNITS.find((u) => u === text) ?? "sec";
}

export function saveRateUnit(unit: RateUnit, store: Store | undefined = defaultStore()): void {
  writePref(RATE_UNIT_KEY, unit, store);
}
