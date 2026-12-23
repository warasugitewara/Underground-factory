// 地図の「数値」（工程のいまの速さ・倍率・層の稼ぎ）を出すか。遊び方の好みなので、まとめ買いの数
// （buy-amount.ts）と同じく、セーブには入れずこの端末の localStorage に覚えておく。はじめは出す。
import { choicePref } from "./device-prefs";

export const MAP_NUMBERS_KEY = "ugf.ui.mapNumbers";

export const { load: loadMapNumbers, save: saveMapNumbers } = choicePref(
  MAP_NUMBERS_KEY,
  [true, false],
  true,
  (show) => (show ? "on" : "off"),
);

// 機械タブの「層の設定」（オーバークロック・モジュール）を開いておくか。はじめは閉じて、機械の
// 一覧を上に出す（開いたままだと、スマホのシートでは機械の行が下へ押し出される）。
export const LAYER_SETTINGS_OPEN_KEY = "ugf.ui.layerSettingsOpen";

export const { load: loadLayerSettingsOpen, save: saveLayerSettingsOpen } = choicePref(
  LAYER_SETTINGS_OPEN_KEY,
  [true, false],
  false,
  (open) => (open ? "open" : "closed"),
);
