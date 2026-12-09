// 機械のまとめ買いの数（×1 / ×10 / ×100 / 最大）。遊び方の好みなので、セーブには入れず
// この端末の localStorage に覚えておく（「はじめから」や読み込みでも変わらない）。
import type { BuyAmount } from "../core/actions";

export const BUY_AMOUNTS: readonly BuyAmount[] = [1, 10, 100, "max"];
export const BUY_AMOUNT_KEY = "ugf.ui.buyAmount";

type Store = Pick<Storage, "getItem" | "setItem">;

function defaultStore(): Store | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

export function loadBuyAmount(store: Store | undefined = defaultStore()): BuyAmount {
  try {
    const text = store?.getItem(BUY_AMOUNT_KEY);
    return BUY_AMOUNTS.find((a) => String(a) === text) ?? 1;
  } catch {
    return 1;
  }
}

export function saveBuyAmount(amount: BuyAmount, store: Store | undefined = defaultStore()): void {
  try {
    store?.setItem(BUY_AMOUNT_KEY, String(amount));
  } catch {
    // 覚えておけなくても、いまの選択はそのまま使える
  }
}
