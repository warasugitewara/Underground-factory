// 鉱石処理（I1・Ruling AV）の流れ（純粋）。層ごとに、精錬へ届く鉱石 R を 1 段目から順に処理する。
//   p1 = min(R, C1)、pk = min(p(k−1), Ck, 材料の取り分)
// 材料（水・薬品・触媒）は全層で共有し、層ごとの欲しい量（min(p(k−1), Ck)）に比例して分ける。
// 値段の倍率 = [(R−p1)·1 + (p1−p2)·2 + (p2−p3)·3 + (p3−p4)·4 + p4·5] / R（R = 0 なら 1）。
// 足りない能力・材料は倍率を下げるだけ（流れは止めない）。
import { PROCESS_CHAIN, type MaterialId } from "../content/process";

/** 1 つの層の、1 つの段の流れ。 */
export interface ProcessStageFlow {
  /** 段の機械の種類。 */
  machine: string;
  /** 処理できる量（鉱石の数/秒。電力の効率・倍率込み）。 */
  capacity: number;
  /** この段で処理したい量（前の段まで処理した量と能力の小さいほう）。 */
  demand: number;
  /** 実際に処理した量。 */
  flow: number;
  /** 材料を使う段の材料。 */
  material?: MaterialId;
  /** 材料が足りて処理できた割合（0..1。材料を使わない段・欲しい量が 0 の段は 1）。 */
  supplied: number;
}

/** 1 つの層のラインの処理。 */
export interface LineProcess {
  /** 精錬へ届く鉱石（R、個/秒）。 */
  input: number;
  /** その層のラインの品物の値段の倍率（1〜5）。 */
  mul: number;
  /** 段ごとの流れ（PROCESS_CHAIN の順）。 */
  stages: ProcessStageFlow[];
}

/** 材料の、全層の合計。 */
export interface MaterialFlow {
  id: MaterialId;
  /** 作る機械の種類。 */
  producer: string;
  /** 作った量（材料の数/秒）。 */
  supply: number;
  /** 全層で使った量。 */
  used: number;
}

export interface ProcessInput {
  layer: string;
  /** 精錬へ届く鉱石（個/秒）。 */
  input: number;
  /** その層の機械の種類ごとの処理能力。 */
  caps: ReadonlyMap<string, number> | undefined;
}

export interface ProcessResult {
  /** 処理の機械が 1 台でもある層だけ。 */
  lines: Map<string, LineProcess>;
  materials: MaterialFlow[];
}

/** 処理の機械がある層か（どこかの段の能力が 0 より大きい）。 */
function hasProcess(caps: ReadonlyMap<string, number> | undefined): boolean {
  if (!caps) return false;
  for (const st of PROCESS_CHAIN) if ((caps.get(st.machine) ?? 0) > 0) return true;
  return false;
}

/**
 * 層ごとの処理。supply は材料を作る機械の種類ごとの、全層の合計の量。
 * 処理の機械が 1 台も無い層は結果に入れない（倍率 1）。
 */
export function computeProcess(
  layers: readonly ProcessInput[],
  supply: (producer: string) => number,
): ProcessResult {
  const rows = layers
    .filter((l) => hasProcess(l.caps))
    .map((l) => ({
      layer: l.layer,
      input: Math.max(0, l.input),
      stages: [] as ProcessStageFlow[],
    }));
  const capsOf = new Map(layers.map((l) => [l.layer, l.caps]));
  const materials: MaterialFlow[] = [];
  PROCESS_CHAIN.forEach((step, k) => {
    let total = 0;
    const demands = rows.map((r) => {
      const prev = k === 0 ? r.input : r.stages[k - 1]!.flow;
      const cap = Math.max(0, capsOf.get(r.layer)?.get(step.machine) ?? 0);
      const demand = Math.min(prev, cap);
      total += demand;
      return { cap, demand };
    });
    let f = 1;
    if (step.material) {
      const made = Math.max(0, supply(step.material.producer));
      if (total > made) f = made / total;
      let used = 0;
      for (const d of demands) used += d.demand * f;
      materials.push({
        id: step.material.id,
        producer: step.material.producer,
        supply: made,
        used,
      });
    }
    rows.forEach((r, i) => {
      const { cap, demand } = demands[i]!;
      r.stages.push({
        machine: step.machine,
        capacity: cap,
        demand,
        flow: demand * f,
        ...(step.material ? { material: step.material.id } : {}),
        supplied: step.material && demand > 0 ? f : 1,
      });
    });
  });
  const lines = new Map<string, LineProcess>();
  for (const r of rows) lines.set(r.layer, { ...r, mul: valueMul(r.input, r.stages) });
  return { lines, materials };
}

/** 値段の倍率：段 k まで処理した分は PROCESS_CHAIN[k].mul 倍（処理しなかった分は 1 倍）。 */
function valueMul(input: number, stages: readonly ProcessStageFlow[]): number {
  if (!(input > 0)) return 1;
  let sum = input;
  let prevMul = 1;
  stages.forEach((st, k) => {
    const mul = PROCESS_CHAIN[k]!.mul;
    sum += st.flow * (mul - prevMul);
    prevMul = mul;
  });
  return sum / input;
}
