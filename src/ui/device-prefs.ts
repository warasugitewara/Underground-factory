// この端末だけに覚えておく表示の好み（まとめ買いの数・速さの単位・地図の数値・層の設定の開き具合）。
// 遊び方の好みなので、セーブには入れず localStorage に置く。読めない・書けない（プライベートモードなど）
// ときは既定のまま遊べるよう、例外は外に出さない。

export type Store = Pick<Storage, "getItem" | "setItem">;

export function defaultStore(): Store | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** 覚えておいた文字列（無い・読めないなら null）。 */
export function readPref(key: string, store: Store | undefined = defaultStore()): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** 覚えておく（書けなくても、いまの選択はそのまま使える）。 */
export function writePref(
  key: string,
  value: string,
  store: Store | undefined = defaultStore(),
): void {
  try {
    store?.setItem(key, value);
  } catch {
    // 覚えておけなくても、いまの選択はそのまま使える
  }
}
