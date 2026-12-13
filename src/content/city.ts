import type { CityStageDef } from "./types";

/**
 * 工場都市（Ruling AW）：2周目（移転1回）から「都市」タブに出る、5段階の建物。お金をいくらでも注ぎ込み、
 * cost に届くと完成して次の段階が開く。特典は移転しても残る。5段階目の完成がクリア。
 * 文言は city.<n>.name・city.<n>.desc（n は 1..5）。
 */
export const city: CityStageDef[] = [
  // 社員寮：留守のあいだに進む上限が1.5倍
  { cost: 1e10, effects: [{ target: { kind: "offlineCap" }, mul: 1.5 }] },
  // 市場通り：全体の生産 ×1.1
  { cost: 1e12, effects: [{ target: { kind: "global" }, mul: 1.1 }] },
  // 鉄道駅：出荷 ×2
  { cost: 1e14, effects: [{ target: { kind: "stage", stage: "ship" }, mul: 2 }] },
  // 発電所街：使う電力 ×0.8
  { cost: 1e16, effects: [{ target: { kind: "powerUse" }, mul: 0.8 }] },
  // 中央タワー：全体の生産 ×1.25。完成でクリア
  { cost: 1e18, effects: [{ target: { kind: "global" }, mul: 1.25 }] },
];
