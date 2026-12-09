import { BALANCE } from "../content";
import type { Content, LayerDef, MachineDef } from "../content";
import { collectEffects, globalMultiplier, mult } from "./effects";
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

export function computeRates(s: GameState, c: Content): Rates {
  const { gen, use, efficiency, eff, defs } = powerStats(s, c);
  const g = buildGraph(s, c, efficiency);
  const flows = computeFlows(g);
  const cap = new Map(g.nodes.map((n) => [n.id, n.capacity]));
  const gm = globalMultiplier(s, c);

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
