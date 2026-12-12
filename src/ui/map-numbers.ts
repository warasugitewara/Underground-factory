// 地図の「数値」（工程のいまの速さ・倍率・層の稼ぎ）を出すか。遊び方の好みなので、まとめ買いの数
// （buy-amount.ts）と同じく、セーブには入れずこの端末の localStorage に覚えておく。はじめは出す。
export const MAP_NUMBERS_KEY = "ugf.ui.mapNumbers";

type Store = Pick<Storage, "getItem" | "setItem">;

function defaultStore(): Store | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function loadMapNumbers(store: Store | undefined = defaultStore()): boolean {
  try {
    return store?.getItem(MAP_NUMBERS_KEY) !== "off";
  } catch {
    return true;
  }
}

export function saveMapNumbers(show: boolean, store: Store | undefined = defaultStore()): void {
  try {
    store?.setItem(MAP_NUMBERS_KEY, show ? "on" : "off");
  } catch {
    // 覚えておけなくても、いまの選択はそのまま使える
  }
}
