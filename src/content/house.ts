import type { FurnitureDef, FurnitureSpot } from "./types";

/**
 * 家の中（猫小屋の中）の家具。値段は 1,500 G から 1e14 G まで、ゲームの進みに沿って1つずつ手が届く
 * （強化の値段 1e2..5e14 と同じ幅）。壁と床を交互に並べる。設置ボーナスは枠に置いたときだけ効く。
 * 所持ボーナス（持っている家具1つにつき全体の生産 +1%：HOUSE.ownedBonus）は置かなくても効く。
 */
export const furniture: FurnitureDef[] = [
  // 猫のクッション：猫の機嫌が下がる速さ ×0.75
  {
    id: "cushion",
    spot: "floor",
    cost: 1_500,
    effects: [{ target: { kind: "catMoodDecay" }, mul: 0.75 }],
  },
  // 柱時計：放置で稼げる上限時間 ×1.25
  {
    id: "clock",
    spot: "wall",
    cost: 30_000,
    effects: [{ target: { kind: "offlineCap" }, mul: 1.25 }],
  },
  // 作業机：掘る力 ×2
  { id: "desk", spot: "floor", cost: 150_000, effects: [{ target: { kind: "click" }, mul: 2 }] },
  // 鉱石の標本棚：採掘 ×1.5
  {
    id: "specimens",
    spot: "wall",
    cost: 2_000_000,
    effects: [{ target: { kind: "stage", stage: "mine" }, mul: 1.5 }],
  },
  // だるまストーブ：使う電力 ×0.85
  {
    id: "stove",
    spot: "floor",
    cost: 20_000_000,
    effects: [{ target: { kind: "powerUse" }, mul: 0.85 }],
  },
  // 鉱山の地図：鉱脈が出る間隔 ×0.8
  {
    id: "map",
    spot: "wall",
    cost: 150_000_000,
    effects: [{ target: { kind: "feverInterval" }, mul: 0.8 }],
  },
  // キャットタワー：猫ポイントのたまる速さ ×1.25
  {
    id: "tower",
    spot: "floor",
    cost: 1e9,
    effects: [{ target: { kind: "catPointRate" }, mul: 1.25 }],
  },
  // トロッコの模型：運搬 ×1.5
  {
    id: "model",
    spot: "wall",
    cost: 1e10,
    effects: [{ target: { kind: "stage", stage: "transport" }, mul: 1.5 }],
  },
  // 金庫：出荷 ×1.5
  {
    id: "safe",
    spot: "floor",
    cost: 1e11,
    effects: [{ target: { kind: "stage", stage: "ship" }, mul: 1.5 }],
  },
  // 鉱夫のランプ：フィーバーの長さ ×1.25
  {
    id: "lamp",
    spot: "wall",
    cost: 8e11,
    effects: [{ target: { kind: "feverDuration" }, mul: 1.25 }],
  },
  // ソファ：猫の機嫌のボーナス ×1.25
  { id: "sofa", spot: "floor", cost: 1e13, effects: [{ target: { kind: "catBonus" }, mul: 1.25 }] },
  // 社訓の額：全体の生産 ×1.1
  { id: "motto", spot: "wall", cost: 1e14, effects: [{ target: { kind: "global" }, mul: 1.1 }] },
];

/** 家の決まりごと。 */
export const HOUSE = {
  /** 持っている家具1つにつき、全体の生産に足す割合（所持ボーナス）。 */
  ownedBonus: 0.01,
  /** 家具を置ける枠の数（壁・床）。 */
  slots: { wall: 3, floor: 3 } satisfies Record<FurnitureSpot, number>,
} as const;

/**
 * 猫の毛色（見た目だけ。ゲームの数字には効かない）。need：持っている家具がこの数そろうと選べる。
 * 文言は coat.<id>。絵の色は art/sprites/cat-look.ts。
 */
export const CAT_COATS = [
  { id: "tabby", need: 0 },
  { id: "black", need: 0 },
  { id: "white", need: 0 },
  { id: "gray", need: 0 },
  { id: "cream", need: 0 },
  { id: "gold", need: 12 },
] as const;
/** 猫の首輪（見た目だけ）。文言は collar.<id>。 */
export const CAT_COLLARS = [
  { id: "none", need: 0 },
  { id: "red", need: 0 },
  { id: "blue", need: 0 },
  { id: "bell", need: 6 },
] as const;
export type CatCoat = (typeof CAT_COATS)[number]["id"];
export type CatCollar = (typeof CAT_COLLARS)[number]["id"];
