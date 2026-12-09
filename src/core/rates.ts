import { BALANCE } from "../content";
import type { Content, LayerDef, MachineDef } from "../content";
import { collectEffects, globalMultiplier, mult } from "./effects";
import {
  computeFlows,
  type GraphNode,
  type NodeFlow,
  type NodeStage,
  type ProductionGraph,
} from "./graph";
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

/** 1 つの工程の処理能力（個/秒）と、実際に流れている量（個/秒）。 */
export interface StageFlow {
  capacity: number;
  flow: number;
}
export type LineStage = "mine" | "transport" | "smelt";
/** 層ごとの工程の流れと、全層で共有する出荷。 */
export interface StageFlows {
  layers: Map<string, Record<LineStage, StageFlow>>;
  ship: StageFlow;
}

const LINE_STAGES = ["mine", "transport", "smelt"] as const satisfies LineStage[];
const SHIP_ID = "surface:ship";

export function currentLayer(depth: number, c: Content): LayerDef {
  let cur = c.layers[0]!;
  for (const l of c.layers) if (l.startDepth <= depth) cur = l;
  return cur;
}

function reachedLayers(s: GameState, c: Content): LayerDef[] {
  return c.layers.filter((l) => l.startDepth <= s.depth);
}

function powerStats(s: GameState, c: Content) {
  const eff = collectEffects(s, c);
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
  const efficiency = use <= gen ? 1 : gen / use;
  return { gen, use, efficiency, eff, defs };
}

function stageCapacity(
  s: GameState,
  defs: Map<string, MachineDef>,
  eff: ReturnType<typeof collectEffects>,
  efficiency: number,
  layer: string,
  stage: string,
): number {
  let cap = 0;
  for (const inst of s.machines) {
    if (inst.layer !== layer) continue;
    const d = defs.get(inst.type);
    if (!d || d.stage !== stage) continue;
    cap +=
      d.output *
      mult(eff, { kind: "machine", id: d.id }) *
      mult(eff, { kind: "stage", stage: d.stage }) *
      (d.powerUse > 0 ? efficiency : 1);
  }
  return cap;
}

export function buildGraph(s: GameState, c: Content, powerEfficiency: number): ProductionGraph {
  const eff = collectEffects(s, c);
  const defs = new Map(c.machines.map((m) => [m.id, m]));
  const nodes: GraphNode[] = [];
  const edges: Array<[string, string]> = [];
  for (const l of reachedLayers(s, c)) {
    for (const stage of LINE_STAGES) {
      nodes.push({
        id: `${l.id}:${stage}`,
        layer: l.id,
        stage,
        capacity: stageCapacity(s, defs, eff, powerEfficiency, l.id, stage),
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
    capacity: stageCapacity(s, defs, eff, powerEfficiency, "surface", "ship"),
  });
  return { nodes, edges };
}

/** 出荷が詰まっているとき、各層のラインが実際に流せる割合（0..1）。 */
function shipScaleOf(ship: NodeFlow | undefined): number {
  return ship && ship.inflow > 0 ? (ship.ore + ship.ingot) / ship.inflow : 1;
}

/**
 * 工程ごとの処理能力と実際の流量（機械の説明に出す）。Rates と同じグラフから求める。
 * 採掘・運搬の「実際」は運搬で運ばれて出荷まで届く量、精錬の「実際」はインゴットにした量。
 */
export function stageFlows(s: GameState, c: Content): StageFlows {
  const { efficiency } = powerStats(s, c);
  const g = buildGraph(s, c, efficiency);
  const flows = computeFlows(g);
  const cap = new Map(g.nodes.map((n) => [n.id, n.capacity]));
  const ship = flows.get(SHIP_ID);
  const scale = shipScaleOf(ship);
  const layers: StageFlows["layers"] = new Map();
  for (const l of reachedLayers(s, c)) {
    const tr = flows.get(`${l.id}:transport`)!;
    const sm = flows.get(`${l.id}:smelt`)!;
    const moved = (tr.ore + tr.ingot) * scale;
    layers.set(l.id, {
      mine: { capacity: cap.get(`${l.id}:mine`) ?? 0, flow: moved },
      transport: { capacity: cap.get(`${l.id}:transport`) ?? 0, flow: moved },
      smelt: { capacity: cap.get(`${l.id}:smelt`) ?? 0, flow: sm.ingot * scale },
    });
  }
  return {
    layers,
    ship: { capacity: cap.get(SHIP_ID) ?? 0, flow: ship ? ship.ore + ship.ingot : 0 },
  };
}

export function computeRates(s: GameState, c: Content): Rates {
  const { gen, use, efficiency, eff, defs } = powerStats(s, c);
  const g = buildGraph(s, c, efficiency);
  const flows = computeFlows(g);
  const cap = new Map(g.nodes.map((n) => [n.id, n.capacity]));
  const gm = globalMultiplier(s, c);

  const ship = flows.get(SHIP_ID);
  const shipSaturated = !!ship && ship.utilization >= 0.999;
  const shipScale = shipScaleOf(ship);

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
    const hasMachines = s.machines.some((m) => m.layer === l.id);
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
  let dig = 0;
  for (const inst of s.machines) {
    const d = defs.get(inst.type);
    if (!d || d.stage !== "dig") continue;
    dig +=
      d.output *
      mult(eff, { kind: "machine", id: d.id }) *
      mult(eff, { kind: "stage", stage: "dig" }) *
      (d.powerUse > 0 ? efficiency : 1);
  }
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
