export type NodeStage = "mine" | "transport" | "smelt" | "ship";
export interface GraphNode {
  id: string;
  layer: string;
  stage: NodeStage;
  capacity: number;
}
export interface ProductionGraph {
  nodes: GraphNode[];
  edges: Array<[from: string, to: string]>;
}
/** utilization = 処理量/capacity（capacity 0 は 0）。inflow = そのノードに入ってきた量（source は産出量）。 */
export interface NodeFlow {
  inflow: number;
  ore: number;
  ingot: number;
  utilization: number;
}

function util(processed: number, capacity: number): number {
  return capacity > 0 ? processed / capacity : 0;
}

/**
 * ノード n に鉱石 oreIn とインゴット ingotIn が入ってきたときの、通したあとの流れ。
 * source はどこからも流れ込まないノード（採掘）で、能力いっぱいの鉱石を出す。
 */
function passThrough(n: GraphNode, source: boolean, oreIn: number, ingotIn: number): NodeFlow {
  const total = oreIn + ingotIn;
  const cap = Math.max(0, n.capacity);
  if (n.stage === "smelt") {
    // 能力の分だけインゴットにし、残りは鉱石のまま通す
    const conv = Math.min(cap, oreIn);
    return {
      inflow: total,
      ore: oreIn - conv,
      ingot: ingotIn + conv,
      utilization: util(conv, cap),
    };
  }
  if (source && n.stage !== "ship") {
    return { inflow: cap, ore: cap, ingot: 0, utilization: cap > 0 ? 1 : 0 };
  }
  // 運搬・出荷：能力を超えた分は、鉱石とインゴットを同じ割合で減らす
  const k = total > cap ? cap / total : 1;
  return {
    inflow: total,
    ore: oreIn * k,
    ingot: ingotIn * k,
    utilization: util(Math.min(total, cap), cap),
  };
}

/** ノードの id を上流から順に並べる（トポロジカル順。流れ込むノードが必ず先に来る）。 */
function upstreamFirst(
  nodes: readonly GraphNode[],
  ins: ReadonlyMap<string, string[]>,
  outs: ReadonlyMap<string, string[]>,
): string[] {
  const waiting = new Map(nodes.map((n) => [n.id, ins.get(n.id)!.length]));
  const order = nodes.filter((n) => waiting.get(n.id) === 0).map((n) => n.id);
  // 回しながら後ろに足す：流れ込むノードが全部並んだものから、順に続きになる
  for (const id of order) {
    for (const to of outs.get(id)!) {
      const left = waiting.get(to)! - 1;
      waiting.set(to, left);
      if (left === 0) order.push(to);
    }
  }
  return order;
}

/** 上流から順に流量を計算する。 */
export function computeFlows(g: ProductionGraph): Map<string, NodeFlow> {
  const nodes = new Map(g.nodes.map((n) => [n.id, n]));
  const ins = new Map<string, string[]>();
  const outs = new Map<string, string[]>();
  for (const n of g.nodes) {
    ins.set(n.id, []);
    outs.set(n.id, []);
  }
  for (const [a, b] of g.edges) {
    if (!nodes.has(a) || !nodes.has(b)) continue;
    ins.get(b)!.push(a);
    outs.get(a)!.push(b);
  }

  const flows = new Map<string, NodeFlow>();
  for (const id of upstreamFirst(g.nodes, ins, outs)) {
    const from = ins.get(id)!;
    let oreIn = 0;
    let ingotIn = 0;
    for (const p of from) {
      const pf = flows.get(p)!;
      oreIn += pf.ore;
      ingotIn += pf.ingot;
    }
    flows.set(id, passThrough(nodes.get(id)!, from.length === 0, oreIn, ingotIn));
  }
  return flows;
}
