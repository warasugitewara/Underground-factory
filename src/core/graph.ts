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

/** トポロジカル順に流量を計算する。 */
export function computeFlows(g: ProductionGraph): Map<string, NodeFlow> {
  const byId = new Map(g.nodes.map((n) => [n.id, n]));
  const ins = new Map<string, string[]>();
  const outs = new Map<string, string[]>();
  const indeg = new Map<string, number>();
  for (const n of g.nodes) {
    ins.set(n.id, []);
    outs.set(n.id, []);
    indeg.set(n.id, 0);
  }
  for (const [a, b] of g.edges) {
    if (!byId.has(a) || !byId.has(b)) continue;
    ins.get(b)!.push(a);
    outs.get(a)!.push(b);
    indeg.set(b, indeg.get(b)! + 1);
  }
  const order: string[] = [];
  const queue = g.nodes.filter((n) => indeg.get(n.id) === 0).map((n) => n.id);
  while (queue.length > 0) {
    const id = queue.shift()!;
    order.push(id);
    for (const to of outs.get(id)!) {
      const d = indeg.get(to)! - 1;
      indeg.set(to, d);
      if (d === 0) queue.push(to);
    }
  }

  const flows = new Map<string, NodeFlow>();
  for (const id of order) {
    const n = byId.get(id)!;
    let oreIn = 0;
    let ingotIn = 0;
    for (const p of ins.get(id)!) {
      const pf = flows.get(p)!;
      oreIn += pf.ore;
      ingotIn += pf.ingot;
    }
    const total = oreIn + ingotIn;
    const cap = Math.max(0, n.capacity);
    const hasIn = ins.get(id)!.length > 0;
    let f: NodeFlow;
    if (n.stage === "ship") {
      const k = total > cap ? cap / total : 1;
      f = {
        inflow: total,
        ore: oreIn * k,
        ingot: ingotIn * k,
        utilization: util(Math.min(total, cap), cap),
      };
    } else if (n.stage === "smelt") {
      const conv = Math.min(cap, oreIn);
      f = {
        inflow: total,
        ore: oreIn - conv,
        ingot: ingotIn + conv,
        utilization: util(conv, cap),
      };
    } else if (!hasIn) {
      // source
      f = { inflow: cap, ore: cap, ingot: 0, utilization: cap > 0 ? 1 : 0 };
    } else {
      const k = total > cap ? cap / total : 1;
      f = {
        inflow: total,
        ore: oreIn * k,
        ingot: ingotIn * k,
        utilization: util(Math.min(total, cap), cap),
      };
    }
    flows.set(id, f);
  }
  return flows;
}
