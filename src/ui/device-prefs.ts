// この端末だけに覚えておく表示の好み（まとめ買いの数・速さの単位・地図の数値・層の設定の開き具合）。
// 遊び方の好みなので、セーブには入れず localStorage に置く。読めない・書けない（プライベートモードなど）
// ときは既定のまま遊べるよう、例外は外に出さない。

type Store = Pick<Storage, "getItem" | "setItem">;

function defaultStore(): Store | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** 覚えておいた文字列（無い・読めないなら null）。 */
function readPref(key: string, store: Store | undefined): string | null {
  try {
    return store?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** 覚えておく（書けなくても、いまの選択はそのまま使える）。 */
function writePref(key: string, value: string, store: Store | undefined): void {
  try {
    store?.setItem(key, value);
  } catch {
    // 覚えておけなくても、いまの選択はそのまま使える
  }
}

/**
 * choices のどれかを選ぶ好みを、key に文字（toText で直したもの）で覚えておく load と save の組。
 * 覚えていない・知らない文字が残っているときは fallback。store を省くと、呼んだときの localStorage。
 */
export function choicePref<T>(
  key: string,
  choices: readonly T[],
  fallback: T,
  toText: (value: T) => string = String,
) {
  return {
    load: (store: Store | undefined = defaultStore()): T => {
      const text = readPref(key, store);
      return choices.find((x) => toText(x) === text) ?? fallback;
    },
    save: (value: T, store: Store | undefined = defaultStore()): void => {
      writePref(key, toText(value), store);
    },
  };
}
