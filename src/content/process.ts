// 鉱石処理（I1・Ruling AV）の段の並び。運搬と精錬のあいだで、層ごとに 1 段目から順に処理する。
// 処理した鉱石は、最後に通った段の倍率だけ品物の値段が上がる（運ぶ量・出荷する量は変わらない）。

/** 処理の材料（作った分は全層で分ける）。文言は material.<id>。 */
export type MaterialId = "water" | "reagent" | "catalyst";

export interface ProcessStep {
  /** この段の機械（stage "process"）。処理できる量は機械の output（鉱石の数/秒）。 */
  machine: string;
  /** この段まで処理した鉱石の値段の倍率。 */
  mul: number;
  /** 鉱石1個の処理に材料1つを使う段：材料と、それを作る機械（stage "material"）。 */
  material?: { id: MaterialId; producer: string };
}

export const PROCESS_CHAIN: readonly ProcessStep[] = [
  { machine: "crusher", mul: 2 },
  { machine: "washer", mul: 3, material: { id: "water", producer: "pump" } },
  { machine: "chem-plant", mul: 4, material: { id: "reagent", producer: "extractor" } },
  { machine: "crystallizer", mul: 5, material: { id: "catalyst", producer: "catalyst-rig" } },
];

/** 鉱石処理を開く設計図アップグレード。 */
export const ORE_LAB_ID = "bp-ore-lab";
