import { describe, it, expect } from "vite-plus/test";
import { computeFlows, type GraphNode, type NodeStage, type ProductionGraph } from "./graph";

function node(layer: string, stage: NodeStage, capacity: number): GraphNode {
  return { id: `${layer}:${stage}`, layer, stage, capacity };
}
function line(layer: string, m: number, t: number, s: number): GraphNode[] {
  return [node(layer, "mine", m), node(layer, "transport", t), node(layer, "smelt", s)];
}
function edges(layers: string[]): Array<[string, string]> {
  return layers.flatMap((l) => [
    [`${l}:mine`, `${l}:transport`] as [string, string],
    [`${l}:transport`, `${l}:smelt`] as [string, string],
    [`${l}:smelt`, "surface:ship"] as [string, string],
  ]);
}

describe("computeFlows", () => {
  it("line flow is the minimum of mine and transport", () => {
    const g: ProductionGraph = {
      nodes: [...line("a", 10, 4, 0), node("surface", "ship", 100)],
      edges: edges(["a"]),
    };
    const f = computeFlows(g);
    const ship = f.get("surface:ship")!;
    expect(ship.ore).toBeCloseTo(4);
    expect(ship.ingot).toBeCloseTo(0);
    expect(f.get("a:transport")!.utilization).toBeCloseTo(1);
  });
  it("smelter converts up to its capacity, rest stays ore", () => {
    const g: ProductionGraph = {
      nodes: [...line("a", 10, 10, 3), node("surface", "ship", 100)],
      edges: edges(["a"]),
    };
    const f = computeFlows(g);
    expect(f.get("a:smelt")!.ingot).toBeCloseTo(3);
    expect(f.get("a:smelt")!.ore).toBeCloseTo(7);
    expect(f.get("surface:ship")!.ingot).toBeCloseTo(3);
    expect(f.get("surface:ship")!.ore).toBeCloseTo(7);
  });
  it("shared ship scales all layers proportionally", () => {
    const g: ProductionGraph = {
      nodes: [...line("a", 6, 6, 0), ...line("b", 4, 4, 0), node("surface", "ship", 5)],
      edges: edges(["a", "b"]),
    };
    const f = computeFlows(g);
    const ship = f.get("surface:ship")!;
    expect(ship.inflow).toBeCloseTo(10);
    expect(ship.ore).toBeCloseTo(5);
    expect(ship.utilization).toBeCloseTo(1);
    const k = (ship.ore + ship.ingot) / ship.inflow;
    expect(f.get("a:smelt")!.ore * k).toBeCloseTo(3);
    expect(f.get("b:smelt")!.ore * k).toBeCloseTo(2);
  });
  it("zero capacity gives zero utilization and no NaN", () => {
    const g: ProductionGraph = {
      nodes: [...line("a", 0, 0, 0), node("surface", "ship", 0)],
      edges: edges(["a"]),
    };
    for (const v of computeFlows(g).values()) {
      expect(v.utilization).toBe(0);
      expect(Number.isNaN(v.ore + v.ingot + v.inflow)).toBe(false);
    }
  });
});
