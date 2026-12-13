// 速さの表示の単位（/秒 か /時）。プレイヤーの声「◯/時より◯/秒がいい」から、既定は /秒。
// 遊び方の好みなので、まとめ買いの数と同じくセーブには入れず、この端末の localStorage に覚えておく。
// 表示だけの設定なので、いまの単位はこのモジュールが持つ（言葉の t() と同じく、表示の関数が読む）。

export type RateUnit = "sec" | "hour";
export const RATE_UNITS: readonly RateUnit[] = ["sec", "hour"];
export const RATE_UNIT_KEY = "ugf.ui.rateUnit";

type Store = Pick<Storage, "getItem" | "setItem">;

let current: RateUnit = "sec";

/** いまの単位。 */
export function rateUnit(): RateUnit {
  return current;
}

/** 単位を変える（覚えておくのは saveRateUnit）。 */
export function setRateUnit(unit: RateUnit): void {
  current = unit;
}

function defaultStore(): Store | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function loadRateUnit(store: Store | undefined = defaultStore()): RateUnit {
  try {
    const text = store?.getItem(RATE_UNIT_KEY);
    return RATE_UNITS.find((u) => u === text) ?? "sec";
  } catch {
    return "sec";
  }
}

export function saveRateUnit(unit: RateUnit, store: Store | undefined = defaultStore()): void {
  try {
    store?.setItem(RATE_UNIT_KEY, unit);
  } catch {
    // 覚えておけなくても、いまの選択はそのまま使える
  }
}
