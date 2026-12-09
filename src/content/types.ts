import type { GameState } from "../core/types";

export type Stage = "mine" | "transport" | "smelt" | "ship" | "power" | "dig" | "cat";
export type Placement = "layer" | "surface" | "frontier";
export type EffectTarget =
  | { kind: "machine"; id: string }
  | { kind: "stage"; stage: Stage }
  | { kind: "global" }
  | { kind: "powerUse" }
  | { kind: "click" }
  | { kind: "offlineCap" }
  | { kind: "catBonus" }
  | { kind: "catPointRate" }
  | { kind: "catMoodDecay" }
  | { kind: "feverDuration" };
export interface Effect {
  target: EffectTarget;
  mul: number;
}
export interface Unlock {
  depth?: number;
  machine?: { id: string; count: number };
  blueprintUpgrade?: string;
}
export interface LayerDef {
  id: string;
  nameKey: string;
  startDepth: number;
  endDepth: number;
  hardness: number;
  /** この層に置く機械の値段の倍率。 */
  costMul: number;
  oreKey: string;
  oreValue: number;
  ingotValue: number;
  color: number;
  colorAlt: number;
}
export interface MachineDef {
  id: string;
  nameKey: string;
  descKey: string;
  stage: Stage;
  placement: Placement;
  unlock: Unlock;
  baseCost: number;
  costGrowth: number;
  output: number;
  powerUse: number;
  sprite: string;
  /**
   * その層にしか無い資源を使う機械は、その層にだけ置ける（placement が 'layer' のときだけ）。
   * 文言 `machine.<id>.home` に理由（「地熱を使う」など）を置く。
   */
  homeLayer?: string;
}
export interface UpgradeDef {
  id: string;
  nameKey: string;
  descKey: string;
  cost: number;
  unlock: Unlock;
  effects: Effect[];
}
export interface PointUpgradeDef {
  id: string;
  nameKey: string;
  descKey: string;
  cost: number;
  unlock?: Unlock;
  effects: Effect[];
}
export interface AchievementDef {
  id: string;
  nameKey: string;
  descKey: string;
  check: (s: GameState) => boolean;
}
export interface Content {
  layers: LayerDef[];
  machines: MachineDef[];
  upgrades: UpgradeDef[];
  catUpgrades: PointUpgradeDef[];
  blueprintUpgrades: PointUpgradeDef[];
  achievements: AchievementDef[];
}
