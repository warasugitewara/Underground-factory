// 地図の「数値」（工程のいまの速さ・倍率・層の稼ぎ）を出すか。遊び方の好みなので、まとめ買いの数
// （buy-amount.ts）と同じく、セーブには入れずこの端末の localStorage に覚えておく。はじめは出す。
import { defaultStore, readPref, writePref, type Store } from "./device-prefs";

export const MAP_NUMBERS_KEY = "ugf.ui.mapNumbers";

export function loadMapNumbers(store: Store | undefined = defaultStore()): boolean {
  return readPref(MAP_NUMBERS_KEY, store) !== "off";
}

export function saveMapNumbers(show: boolean, store: Store | undefined = defaultStore()): void {
  writePref(MAP_NUMBERS_KEY, show ? "on" : "off", store);
}

// 機械タブの「層の設定」（オーバークロック・モジュール）を開いておくか。はじめは閉じて、機械の
// 一覧を上に出す（開いたままだと、スマホのシートでは機械の行が下へ押し出される）。
export const LAYER_SETTINGS_OPEN_KEY = "ugf.ui.layerSettingsOpen";

export function loadLayerSettingsOpen(store: Store | undefined = defaultStore()): boolean {
  return readPref(LAYER_SETTINGS_OPEN_KEY, store) === "open";
}

export function saveLayerSettingsOpen(
  open: boolean,
  store: Store | undefined = defaultStore(),
): void {
  writePref(LAYER_SETTINGS_OPEN_KEY, open ? "open" : "closed", store);
}
