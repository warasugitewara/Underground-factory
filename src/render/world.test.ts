import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { newGame } from "../core/state";
import {
  SURFACE_H,
  LAYER_H,
  GROUND_Y,
  SURFACE_SPOTS,
  SURFACE_GRID,
  depthToY,
  yToDepth,
  layoutWorld,
} from "./world";

const withMachines = (list: Array<[string, string]>, depth = 0) => {
  const s = newGame(0);
  s.depth = depth;
  list.forEach(([type, layer], i) => s.machines.push({ id: i + 1, type, layer, slot: 0 }));
  s.nextMachineId = list.length + 1;
  return s;
};

describe("world layout", () => {
  it("depthToY and yToDepth are inverse", () => {
    for (const d of [0, 10, 50, 120, 150, 299, 400]) {
      expect(yToDepth(depthToY(d, CONTENT), CONTENT)).toBeCloseTo(d, 6);
    }
    expect(depthToY(0, CONTENT)).toBe(SURFACE_H);
    expect(depthToY(CONTENT.layers[0]!.endDepth, CONTENT)).toBe(SURFACE_H + LAYER_H);
    expect(depthToY(CONTENT.layers[1]!.startDepth, CONTENT)).toBe(SURFACE_H + LAYER_H);
  });
  it("machines get stable slots per layer and stage; overflow beyond 18", () => {
    const L = CONTENT.layers[0]!.id;
    const a = layoutWorld(withMachines([["drill", L]]), CONTENT);
    const r1 = a.slots.get(1)!;
    const b = layoutWorld(
      withMachines([
        ["drill", L],
        ["drill", L],
        ["drill", L],
      ]),
      CONTENT,
    );
    expect(b.slots.get(1)).toEqual(r1);
    expect(b.slots.get(2)).not.toEqual(b.slots.get(1));
    expect(b.slots.size).toBe(3);
    const many = layoutWorld(
      withMachines(Array.from({ length: 21 }, () => ["drill", L] as [string, string])),
      CONTENT,
    );
    expect(many.slots.size).toBe(18);
    expect(many.overflow).toHaveLength(1);
    expect(many.overflow[0]).toMatchObject({ layer: L, stage: "mine", count: 3 });
    const lay = layoutWorld(withMachines([["drill", L]]), CONTENT);
    expect(lay.slots.get(1)!.x).toBeGreaterThanOrEqual(lay.shaftX);
    const layer = lay.layers[0]!.rect;
    const r = lay.slots.get(1)!;
    expect(r.y).toBeGreaterThanOrEqual(layer.y);
    expect(r.y + r.h).toBeLessThanOrEqual(layer.y + layer.h);
  });
  it("surface and frontier machines are placed", () => {
    const ship = CONTENT.machines.find((m) => m.stage === "ship")!;
    const cat = CONTENT.machines.find((m) => m.stage === "cat")!;
    const dig = CONTENT.machines.find((m) => m.stage === "dig")!;
    const lay = layoutWorld(
      withMachines(
        [
          [ship.id, "surface"],
          [cat.id, "surface"],
          [dig.id, "frontier"],
        ],
        20,
      ),
      CONTENT,
    );
    expect(lay.slots.size).toBe(3);
    expect(lay.slots.get(1)!.y).toBeLessThan(SURFACE_H);
    expect(lay.slots.get(2)!.y).toBeLessThan(SURFACE_H);
    expect(lay.slots.get(3)!.y).toBeLessThanOrEqual(lay.frontierY);
    expect(lay.slots.get(3)!.x).toBeGreaterThanOrEqual(lay.digFace.x + lay.digFace.w);
  });
  it("a new game keeps the dig face, its chamber and the diggers underground", () => {
    const dig = CONTENT.machines.find((m) => m.stage === "dig")!;
    for (const depth of [0, 5, 13]) {
      const lay = layoutWorld(
        withMachines(
          Array.from({ length: 8 }, () => [dig.id, "frontier"] as [string, string]),
          depth,
        ),
        CONTENT,
      );
      expect(lay.digFace.y, `depth ${depth}`).toBeGreaterThanOrEqual(SURFACE_H);
      for (const r of lay.slots.values())
        expect(r.y, `depth ${depth}`).toBeGreaterThanOrEqual(SURFACE_H);
    }
  });
  it("surface machines stand on the ground in one row, ship by the depot and cat by the cat house", () => {
    const ship = CONTENT.machines.find((m) => m.stage === "ship")!;
    const cat = CONTENT.machines.find((m) => m.stage === "cat")!;
    const list: Array<[string, string]> = [
      ...Array.from({ length: 5 }, () => [ship.id, "surface"] as [string, string]),
      [cat.id, "surface"],
    ];
    const lay = layoutWorld(withMachines(list), CONTENT);
    const ships = [1, 2, 3, 4, 5].map((id) => lay.slots.get(id)!);
    for (const r of ships) {
      expect(r.y + r.h).toBe(GROUND_Y);
      expect(r.x).toBeGreaterThanOrEqual(SURFACE_SPOTS.depot.x + SURFACE_SPOTS.depot.w);
    }
    const c = lay.slots.get(6)!;
    expect(c.y + c.h).toBe(GROUND_Y);
    expect(Math.abs(c.x - SURFACE_SPOTS.catHouse.x)).toBeLessThan(400);
    // 1 列に収まらない分だけ 2 列目（上の段）へ
    const many = layoutWorld(
      withMachines(
        Array.from(
          { length: SURFACE_GRID.ship.cols + 1 },
          () => [ship.id, "surface"] as [string, string],
        ),
      ),
      CONTENT,
    );
    const last = many.slots.get(SURFACE_GRID.ship.cols + 1)!;
    expect(last.y + last.h).toBe(GROUND_Y - last.h);
  });
  it("digFace sits at the frontier", () => {
    const lay = layoutWorld(withMachines([], 100), CONTENT);
    expect(lay.frontierY).toBe(depthToY(100, CONTENT));
    expect(lay.digFace.w).toBe(192);
    expect(lay.digFace.h).toBe(96);
    expect(lay.digFace.y + lay.digFace.h).toBe(lay.frontierY);
    expect(lay.digFace.x + lay.digFace.w / 2).toBe(lay.shaftX);
  });
  it("open-ended last layer: finite exact inverse, frontier and height keep advancing", () => {
    const top = SURFACE_H + (CONTENT.layers.length - 1) * LAYER_H;
    for (const d of [1200, 1500, 5000]) {
      const y = depthToY(d, CONTENT);
      expect(Number.isFinite(y)).toBe(true);
      expect(yToDepth(y, CONTENT)).toBeCloseTo(d, 6);
    }
    expect(depthToY(1200, CONTENT)).toBe(top);
    expect(depthToY(1600, CONTENT)).toBe(top + LAYER_H);
    expect(yToDepth(top + 96, CONTENT)).toBeCloseTo(1300, 6);
    expect(yToDepth(top, CONTENT)).toBe(1200);
    expect(yToDepth(-50, CONTENT)).toBe(0);
    const a = layoutWorld(withMachines([], 1300), CONTENT);
    const b = layoutWorld(withMachines([], 5000), CONTENT);
    expect(b.digFace.y).toBeGreaterThan(a.digFace.y);
    expect(a.digFace.y).toBeGreaterThanOrEqual(top);
    expect(b.height).toBeGreaterThan(a.height);
    expect(b.height).toBe(b.frontierY + LAYER_H);
    expect(layoutWorld(withMachines([], 0), CONTENT).height).toBe(top + LAYER_H);
  });
  it("marks unreached layers locked", () => {
    const lay = layoutWorld(withMachines([], 60), CONTENT);
    expect(lay.layers[0]!.unlocked).toBe(true);
    expect(lay.layers[1]!.unlocked).toBe(true);
    expect(lay.layers[2]!.unlocked).toBe(false);
    expect(lay.height).toBe(SURFACE_H + CONTENT.layers.length * LAYER_H);
  });
});
