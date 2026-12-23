import { textKeys } from "./text-keys";
import type { Effect, PointUpgradeDef } from "./types";

/** 設計図で買う強化1つ。文言は bp.<id>.name・desc。 */
const up = (id: string, cost: number, effects: Effect[]): PointUpgradeDef => ({
  id,
  ...textKeys("bp", id),
  cost,
  effects,
});

export const blueprintUpgrades: PointUpgradeDef[] = [
  up("bp-global", 1, [{ target: { kind: "global" }, mul: 1.25 }]),
  up("bp-click", 3, [{ target: { kind: "click" }, mul: 3 }]),
  up("bp-offline", 5, [{ target: { kind: "offlineCap" }, mul: 2 }]),
  up("bp-mine", 8, [{ target: { kind: "stage", stage: "mine" }, mul: 2 }]),
  up("bp-transport", 8, [{ target: { kind: "stage", stage: "transport" }, mul: 2 }]),
  up("bp-smelt", 8, [{ target: { kind: "stage", stage: "smelt" }, mul: 2 }]),
  up("bp-ship", 8, [{ target: { kind: "stage", stage: "ship" }, mul: 2 }]),
  up("bp-fever", 10, [{ target: { kind: "feverDuration" }, mul: 2 }]),
  up("bp-power", 12, [{ target: { kind: "powerUse" }, mul: 0.7 }]),
  up("bp-alloy-lab", 15, [{ target: { kind: "stage", stage: "dig" }, mul: 1.5 }]),
  // 鉱石処理（I1・Ruling AV）：エンドコンテンツ。1回移転したあとにだけ一覧に出す
  { ...up("bp-ore-lab", 20, []), unlock: { relocations: 1, hidden: true } },
];
