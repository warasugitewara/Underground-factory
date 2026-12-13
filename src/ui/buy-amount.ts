// 機械のまとめ買いの数（×1 / ×10 / ×100 / 最大）。遊び方の好みなので、セーブには入れず
// この端末の localStorage に覚えておく（「はじめから」や読み込みでも変わらない）。
import type { BuyAmount } from "../core/actions";
import { defaultStore, readPref, writePref, type Store } from "./device-prefs";

export const BUY_AMOUNTS: readonly BuyAmount[] = [1, 10, 100, "max"];
export const BUY_AMOUNT_KEY = "ugf.ui.buyAmount";

export function loadBuyAmount(store: Store | undefined = defaultStore()): BuyAmount {
  const text = readPref(BUY_AMOUNT_KEY, store);
  return BUY_AMOUNTS.find((a) => String(a) === text) ?? 1;
}

export function saveBuyAmount(amount: BuyAmount, store: Store | undefined = defaultStore()): void {
  writePref(BUY_AMOUNT_KEY, String(amount), store);
}
