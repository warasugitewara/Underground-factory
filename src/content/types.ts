import type { GameState } from "../core/types";

export type Stage =
  | "mine"
  | "transport"
  | "smelt"
  | "ship"
  | "power"
  | "dig"
  | "cat"
  /** 鉱石処理（I1）：運搬と精錬のあいだで鉱石を処理して、品物の値段を上げる。 */
  | "process"
  /** 鉱石処理の材料（水・薬品・触媒）を作る。作った分は全層で分ける。 */
  | "material";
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
  | { kind: "feverDuration" }
  | { kind: "feverInterval" };
export interface Effect {
  target: EffectTarget;
  mul: number;
  /**
   * 猫のミルク（実績の数で決まる）に比例して効く分（子猫の強化）。あれば、効く倍率は
   * mul ×（1 + ミルク × perMilk）。core/effects の purchasedEffects だけがこれを倍率に直す。
   */
  perMilk?: number;
}
export interface Unlock {
  depth?: number;
  machine?: { id: string; count: number };
  blueprintUpgrade?: string;
  /** 持っている実績の数がこれ以上。 */
  achievements?: number;
  /** 移転した回数がこれ以上。 */
  relocations?: number;
  /**
   * 工程 stage の機械（types に並べた種類）の台数分の合計がこれ以上（熟練の強化：Ruling AX）。
   * 台数は機械の索引から読む（改良型は10台、上位型は100台）。
   */
  stageUnits?: { stage: Stage; types: readonly string[]; count: number };
  /**
   * 開くまでは未解放の一覧（「？？？」）にも出さない（エンドコンテンツ：はじめて遊ぶ人には見せない）。
   */
  hidden?: true;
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
/** 実績の進み具合の単位（一覧の「12/50台」の「台」など。文言は ui.ach.progress.<unit>）。 */
export type AchievementUnit =
  | "money"
  | "depth"
  | "machines"
  | "clicks"
  | "blueprints"
  | "times"
  | "items"
  | "ore"
  | "playMs";
export interface AchievementDef {
  id: string;
  nameKey: string;
  descKey: string;
  /** c は内容（鉱石処理の実績のように、レートを見る実績が使う）。 */
  check: (s: GameState, c: Content) => boolean;
  /**
   * これがそろうまで（または取るまで）「実績」タブの一覧に出さず、数にも入れない（エンドコンテンツの
   * 実績を、はじめて遊ぶ人に見せない）。取った実績の効果は、ほかの実績と同じ。
   */
  requires?: Unlock;
  /** 数で測れる実績の目標（check は value(s) >= need と同じ）。一覧に進み具合を出す。 */
  goal?: { value: (s: GameState) => number; need: number; unit: AchievementUnit };
}
/**
 * 季節（C13）。実際の日付（ゲームの時計 s.now の、その端末の暦）で from から to まで（両端を含む。
 * 年をまたいでもよい）。季節のあいだ、鉱脈から季節の鉱石（ores）が見つかる。
 */
export interface SeasonDef {
  id: string;
  nameKey: string;
  /** [月, 日]（1月 = 1）。 */
  from: [number, number];
  to: [number, number];
  /** 季節の鉱石の id（見つかる順）。文言は seasonOre.<id>.name。 */
  ores: string[];
  /** 鉱脈の光の色。 */
  color: number;
}
/**
 * 部品（I6）。その層の延べ棒（インゴット）ingots 個と、sub があれば下の部品 sub.n 個から1つ作る。
 * 下の部品が足りなければ、自動クラフトがその場で下の部品から作る。
 */
export interface PartDef {
  id: string;
  nameKey: string;
  descKey: string;
  /** 延べ棒を取る層。 */
  layer: string;
  ingots: number;
  sub?: { part: string; n: number };
}
/** 部品で作る強化（I6）：お金と部品の両方で買う。移転で消える。 */
export interface PartUpgradeDef {
  id: string;
  nameKey: string;
  descKey: string;
  cost: number;
  /** 部品の id → 個数。 */
  parts: Record<string, number>;
  unlock: Unlock;
  effects: Effect[];
}
/**
 * 工場都市の段階（Ruling AW）。お金を cost まで注ぎ込むと完成し、effects がずっと効く（移転しても残る）。
 * 文言は city.<n>.name・city.<n>.desc（n は 1 から）。
 */
export interface CityStageDef {
  cost: number;
  effects: Effect[];
}
/** 家具を置く場所：壁か床（家の中に、それぞれ HOUSE_SLOTS の数だけ枠がある）。 */
export type FurnitureSpot = "wall" | "floor";
/**
 * 家具（家の中）。お金で一度だけ買う。持っているだけで所持ボーナス（全体の生産 +1%）、
 * 枠に置くと effects（設置ボーナス）も効く。移転しても残る。文言は furniture.<id>.name・desc。
 */
export interface FurnitureDef {
  id: string;
  spot: FurnitureSpot;
  cost: number;
  effects: Effect[];
}
export interface Content {
  layers: LayerDef[];
  machines: MachineDef[];
  upgrades: UpgradeDef[];
  catUpgrades: PointUpgradeDef[];
  blueprintUpgrades: PointUpgradeDef[];
  achievements: AchievementDef[];
  seasons: SeasonDef[];
  parts: PartDef[];
  partUpgrades: PartUpgradeDef[];
  /** 工場都市の段階（順に建てる）。 */
  city: CityStageDef[];
  /** 家の中の家具（一覧に出す順）。 */
  furniture: FurnitureDef[];
}
