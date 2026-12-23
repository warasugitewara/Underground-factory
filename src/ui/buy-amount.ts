// 機械のまとめ買いの数（×1 / ×10 / ×100 / 最大）。遊び方の好みなので、セーブには入れず
// この端末の localStorage に覚えておく（「はじめから」や読み込みでも変わらない）。
import type { BuyAmount } from "../core/actions";
import { choicePref } from "./device-prefs";

export const BUY_AMOUNTS: readonly BuyAmount[] = [1, 10, 100, "max"];
export const BUY_AMOUNT_KEY = "ugf.ui.buyAmount";

export const { load: loadBuyAmount, save: saveBuyAmount } = choicePref(
  BUY_AMOUNT_KEY,
  BUY_AMOUNTS,
  1,
);
