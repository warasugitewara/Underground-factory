import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import type { MachineDef } from "../content";
import { buyMachines } from "../core/actions";
import { seededRng } from "../core/game";
import { newGame } from "../core/state";
import type { GameState, Rng } from "../core/types";
import {
  CHAMBER_H,
  FACE_H,
  FACE_MIN_BOTTOM,
  FACE_W,
  FRONTIER_COLS,
  FRONTIER_ROWS,
  GRID_TOP,
  LAYER_H,
  SHAFT_X,
  SLOT,
  ROWS,
  SURFACE_GRID,
  SURFACE_H,
  WORLD_W,
  ZONES,
  depthToY,
  layoutWorld,
  machinePlacement,
  zoneOf,
  type Rect,
  type WorldLayout,
} from "./world";

type Grid = { x: number; y: number; cols: number; rows: number; up?: boolean };
const slotRect = (g: Grid, idx: number): Rect => ({
  x: g.x + (idx % g.cols) * SLOT,
  y: g.y + (g.up ? -1 : 1) * Math.floor(idx / g.cols) * SLOT,
  w: SLOT,
  h: SLOT,
});

/** 深さと切り離す前の layoutWorld（42d266d）の機械の並べ方を写したもの（並びは上位から）。 */
function oldMachineLayout(s: GameState): Pick<WorldLayout, "slots" | "overflow"> {
  const c = CONTENT;
  const frontierY = depthToY(s.depth, c);
  const faceBottom = Math.max(frontierY, FACE_MIN_BOTTOM);
  const digFace: Rect = { x: SHAFT_X - FACE_W / 2, y: faceBottom - FACE_H, w: FACE_W, h: FACE_H };
  const layerIndex = new Map(c.layers.map((l, i) => [l.id, i]));
  const defs = new Map<string, MachineDef>(c.machines.map((m) => [m.id, m]));
  const gridFor = (layer: string, def: MachineDef): Grid | null => {
    if (layer === "frontier") {
      return {
        x: digFace.x,
        y: digFace.y - SLOT,
        cols: FRONTIER_COLS,
        rows: FRONTIER_ROWS,
        up: true,
      };
    }
    if (layer === "surface") {
      if (def.stage === "ship") return SURFACE_GRID.ship;
      if (def.stage === "cat") return SURFACE_GRID.cat;
      return null;
    }
    const li = layerIndex.get(layer);
    // 鉱石処理（I1）の機械は、精錬・電力の区画を一緒に使う（zoneOf）
    const zone = zoneOf(def.stage);
    if (li === undefined || zone === undefined) return null;
    const z = ZONES[zone];
    return { x: z.x0, y: SURFACE_H + li * LAYER_H + GRID_TOP, cols: z.cols, rows: ROWS };
  };
  const slots = new Map<number, Rect>();
  const groups = new Map<string, { layer: string; stage: string; grid: Grid; n: number }>();
  // 上位から（機械の種類の並びで後ろ・ティアの高い順）、そのあとは slot・id の順
  const rank = new Map(c.machines.map((m, i) => [m.id, i]));
  const rankOf = (m: GameState["machines"][number]) => rank.get(m.type) ?? -1;
  const order = [...s.machines].sort(
    (a, b) =>
      rankOf(b) - rankOf(a) || (b.tier ?? 1) - (a.tier ?? 1) || a.slot - b.slot || a.id - b.id,
  );
  for (const m of order) {
    const def = defs.get(m.type);
    if (!def) continue;
    const grid = gridFor(m.layer, def);
    if (!grid) continue;
    const stage =
      (m.layer !== "surface" && m.layer !== "frontier" && zoneOf(def.stage)) || def.stage;
    const key = `${m.layer}\u0000${stage}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { layer: m.layer, stage, grid, n: 0 }));
    if (g.n < grid.cols * grid.rows) slots.set(m.id, slotRect(grid, g.n));
    g.n++;
  }
  const overflow: WorldLayout["overflow"] = [];
  for (const g of groups.values()) {
    const cap = g.grid.cols * g.grid.rows;
    if (g.n <= cap) continue;
    overflow.push({
      layer: g.layer,
      stage: g.stage,
      count: g.n - cap,
      at: {
        x: g.grid.x,
        y: g.grid.up ? g.grid.y - (g.grid.rows - 1) * SLOT - 28 : g.grid.y + g.grid.rows * SLOT + 8,
        w: g.grid.cols * SLOT,
        h: 24,
      },
      align: g.layer === "surface" ? "start" : "end",
    });
  }
  return { slots, overflow };
}

const PLACES = [...CONTENT.layers.map((l) => l.id), "surface", "frontier", "nowhere"];
const TYPES = [...CONTENT.machines.map((m) => m.id), "unknown-machine"];
const pick = <T>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;

/** でたらめな機械（id は飛び飛び・順不同もあり）。 */
function randomState(rng: Rng): GameState {
  const s = newGame(0);
  s.depth = rng() * 3_000;
  const ids = Array.from({ length: Math.floor(rng() * 200) }, (_, i) => i * 2 + 1);
  if (rng() < 0.3) ids.reverse();
  for (const id of ids)
    s.machines.push({ id, type: pick(rng, TYPES), layer: pick(rng, PLACES), slot: 0 });
  s.nextMachineId = ids.length * 2 + 1;
  return s;
}

const sorted = (m: Map<number, Rect>) => [...m.entries()].sort((a, b) => a[0] - b[0]);

describe("machine placement is decoupled from depth (P4)", () => {
  it("places every machine exactly as before, at any depth", () => {
    const rng = seededRng(5);
    for (let k = 0; k < 60; k++) {
      const s = randomState(rng);
      for (const depth of [s.depth, 0, 37.5, 1_234.5]) {
        s.depth = depth;
        const want = oldMachineLayout(s);
        const got = layoutWorld(s, CONTENT);
        expect(sorted(got.slots)).toEqual(sorted(want.slots));
        expect(got.overflow).toEqual(want.overflow);
      }
    }
  });

  it("digging does not place the machines again; buying does", () => {
    const s = newGame(0);
    s.depth = 200;
    s.money = 1e30;
    buyMachines(s, CONTENT, "drill", "topsoil", 20);
    buyMachines(s, CONTENT, "digger", "frontier", 12);
    const p = machinePlacement(s, CONTENT);
    const before = layoutWorld(s, CONTENT);
    s.depth += 3;
    expect(machinePlacement(s, CONTENT)).toBe(p);
    const after = layoutWorld(s, CONTENT);
    // 最前線の機械は岩と一緒に下がる。層の機械は動かない
    const digger = s.machines.find((m) => m.type === "digger")!.id;
    const drill = s.machines.find((m) => m.type === "drill")!.id;
    expect(after.slots.get(digger)!.y).toBeGreaterThan(before.slots.get(digger)!.y);
    expect(after.slots.get(drill)).toEqual(before.slots.get(drill));
    buyMachines(s, CONTENT, "belt", "topsoil", 1);
    expect(machinePlacement(s, CONTENT)).not.toBe(p);
    expect(layoutWorld(s, CONTENT).slots.size).toBe(before.slots.size + 1);
  });

  it("the frontier grid still sits on the dig face (the chamber is unchanged)", () => {
    const s = newGame(0);
    s.depth = 900;
    s.machines.push({ id: 1, type: "digger", layer: "frontier", slot: 0 });
    const lay = layoutWorld(s, CONTENT);
    expect(lay.slots.get(1)!.y + SLOT).toBe(lay.digFace.y);
    expect(lay.digChamber.h).toBe(CHAMBER_H);
    expect(lay.width).toBe(WORLD_W);
  });
});
