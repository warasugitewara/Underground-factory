import { BALANCE } from "../content";
import type { Content, LayerDef, MachineDef } from "../content";
import { collectEffects, mult } from "./effects";
import { computeFlows, type GraphNode, type NodeStage, type ProductionGraph } from "./graph";
import type { GameState } from "./types";

export interface LayerLine {
  layer: string;
  ore: number;
  ingot: number;
  moneyPerSec: number;
  bottleneck: NodeStage | null;
  smeltShort: boolean;
}
export interface Rates {
  moneyPerSec: number;
  /** 掘削量/秒（硬さで割る前）。advanceDepth に渡す値。 */
  digPower: number;
  digMetersPerSec: number;
  clickPower: number;
  clickMoney: number;
  powerGen: number;
  powerUse: number;
  powerEfficiency: number;
  lines: LayerLine[];
}

const LINE_STAGES = ["mine", "transport", "smelt"] as const;
const SHIP_ID = "surface:ship";

export function currentLayer(depth: number, c: Content): LayerDef {
  let cur = c.layers[0]!;
  for (const l of c.layers) if (l.startDepth <= depth) cur = l;
  return cur;
}

function reachedLayers(s: GameState, c: Content): LayerDef[] {
  return c.layers.filter((l) => l.startDepth <= s.depth);
}

type Effects = ReturnType<typeof collectEffects>;

interface Scan {
  gen: number;
  use: number;
  efficiency: number;
  /** 層（と 'surface'）ごと・工程ごとの処理能力。電力の効率込み。 */
  caps: Map<string, Map<string, number>>;
  /** 掘削力/秒（全体倍率を掛ける前）。 */
  dig: number;
}

/**
 * 機械を2回なめて、電力・工程ごとの処理能力・掘削力をまとめる（機械が数千台でも軽く済むように）。
 * 1回目で電力の効率を決め（forcedEfficiency があればそれを使う）、2回目で効率込みの能力を足す。
 */
function scanMachines(s: GameState, c: Content, eff: Effects, forcedEfficiency?: number): Scan {
  const defs = new Map(c.machines.map((m) => [m.id, m]));
  const puMult = mult(eff, { kind: "powerUse" });
  let gen = 0;
  let use = 0;
  for (const inst of s.machines) {
    const d = defs.get(inst.type);
    if (!d) continue;
    if (d.stage === "power") gen += d.output * mult(eff, { kind: "machine", id: d.id });
    use += d.powerUse * puMult;
  }
  const efficiency = forcedEfficiency ?? (use <= gen ? 1 : gen / use);

  const perUnit = new Map<string, number>();
  const unit = (d: MachineDef): number => {
    let u = perUnit.get(d.id);
    if (u === undefined) {
      u =
        d.output *
        mult(eff, { kind: "machine", id: d.id }) *
        mult(eff, { kind: "stage", stage: d.stage }) *
        (d.powerUse > 0 ? efficiency : 1);
      perUnit.set(d.id, u);
    }
    return u;
  };
  const caps = new Map<string, Map<string, number>>();
  let dig = 0;
  for (const inst of s.machines) {
    const d = defs.get(inst.type);
    if (!d) continue;
    if (d.stage === "dig") {
      dig += unit(d);
      continue;
    }
    let byStage = caps.get(inst.layer);
    if (!byStage) caps.set(inst.layer, (byStage = new Map()));
    byStage.set(d.stage, (byStage.get(d.stage) ?? 0) + unit(d));
  }
  return { gen, use, efficiency, caps, dig };
}

function graphFrom(s: GameState, c: Content, caps: Scan["caps"]): ProductionGraph {
  const nodes: GraphNode[] = [];
  const edges: Array<[string, string]> = [];
  for (const l of reachedLayers(s, c)) {
    for (const stage of LINE_STAGES) {
      nodes.push({
        id: `${l.id}:${stage}`,
        layer: l.id,
        stage,
        capacity: caps.get(l.id)?.get(stage) ?? 0,
      });
    }
    edges.push([`${l.id}:mine`, `${l.id}:transport`]);
    edges.push([`${l.id}:transport`, `${l.id}:smelt`]);
    edges.push([`${l.id}:smelt`, SHIP_ID]);
  }
  nodes.push({
    id: SHIP_ID,
    layer: "surface",
    stage: "ship",
    capacity: caps.get("surface")?.get("ship") ?? 0,
  });
  return { nodes, edges };
}

/** 電力の効率 powerEfficiency を与えて生産のグラフを作る（検証・テスト用）。 */
export function buildGraph(s: GameState, c: Content, powerEfficiency: number): ProductionGraph {
  return graphFrom(s, c, scanMachines(s, c, collectEffects(s, c), powerEfficiency).caps);
}

export function computeRates(s: GameState, c: Content): Rates {
  const eff = collectEffects(s, c);
  const { gen, use, efficiency, caps, dig } = scanMachines(s, c, eff);
  const g = graphFrom(s, c, caps);
  const flows = computeFlows(g);
  const cap = new Map(g.nodes.map((n) => [n.id, n.capacity]));
  const gm = mult(eff, { kind: "global" });

  const ship = flows.get(SHIP_ID);
  const shipSaturated = !!ship && ship.utilization >= 0.999;
  const shipScale = ship && ship.inflow > 0 ? (ship.ore + ship.ingot) / ship.inflow : 1;

  const lines: LayerLine[] = [];
  let moneyBase = 0;
  for (const l of reachedLayers(s, c)) {
    const smelt = flows.get(`${l.id}:smelt`)!;
    const ore = smelt.ore * shipScale;
    const ingot = smelt.ingot * shipScale;
    const money = (ore * l.oreValue + ingot * l.ingotValue) * gm;
    moneyBase += money;
    const mineCap = cap.get(`${l.id}:mine`) ?? 0;
    const transCap = cap.get(`${l.id}:transport`) ?? 0;
    const hasMachines = caps.has(l.id);
    let bottleneck: NodeStage | null = null;
    if (hasMachines) {
      if (shipSaturated && smelt.inflow > 0 && shipScale < 0.999) bottleneck = "ship";
      else bottleneck = transCap < mineCap ? "transport" : "mine";
    }
    lines.push({
      layer: l.id,
      ore,
      ingot,
      moneyPerSec: money,
      bottleneck,
      smeltShort: (cap.get(`${l.id}:smelt`) ?? 0) < smelt.inflow - 1e-9,
    });
  }

  const layer = currentLayer(s.depth, c);
  const clickMult = mult(eff, { kind: "click" });
  const clickPower = BALANCE.clickPowerBase * clickMult;

  return {
    moneyPerSec: moneyBase,
    digPower: dig * gm,
    digMetersPerSec: (dig * gm) / layer.hardness,
    clickPower,
    clickMoney: BALANCE.clickMoneyBase * clickMult * layer.oreValue * gm,
    powerGen: gen,
    powerUse: use,
    powerEfficiency: efficiency,
    lines,
  };
}
