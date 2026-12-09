import type { Content, MachineDef, Stage } from "../content/types";
import type { GameState } from "../core/types";

export const TILE = 16,
  WORLD_W = 1920,
  SURFACE_H = 192,
  LAYER_H = 384;
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface WorldLayout {
  width: number;
  height: number;
  surface: Rect;
  layers: Array<{ id: string; rect: Rect; unlocked: boolean }>;
  shaftX: number;
  frontierY: number;
  digFace: Rect;
  slots: Map<number, Rect>;
  overflow: Array<{ layer: string; stage: string; count: number; at: Rect }>;
}

export const SLOT = 3 * TILE; // 48
export const COLS = 6;
export const ROWS = 3;
export const SHAFT_X = 96;
export const HQ_AREA: Rect = { x: 0, y: 0, w: 384, h: SURFACE_H };
export const CAT_HOUSE: Rect = { x: 1536, y: 0, w: 384, h: SURFACE_H };
const ZONE_X0 = 480;
const ZONE_W = 360;
const LAYER_STAGES: Stage[] = ["mine", "transport", "smelt", "power"];
const GRID_TOP = 48;

interface Grid {
  x: number;
  y: number;
  cols: number;
  rows: number;
}

/** 最終層（endDepth=Infinity）は 400m = LAYER_H の固定縮尺で下へ伸びる。 */
const OPEN_LAYER_M = 400;
const layerSpan = (l: { startDepth: number; endDepth: number }) =>
  Number.isFinite(l.endDepth) ? l.endDepth - l.startDepth : OPEN_LAYER_M;

export function depthToY(depth: number, c: Content): number {
  const ls = c.layers;
  if (ls.length === 0) return SURFACE_H;
  if (depth <= ls[0]!.startDepth) return SURFACE_H;
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i]!;
    if (depth <= l.endDepth || i === ls.length - 1) {
      return SURFACE_H + i * LAYER_H + ((depth - l.startDepth) / layerSpan(l)) * LAYER_H;
    }
  }
  return SURFACE_H;
}

export function yToDepth(y: number, c: Content): number {
  const ls = c.layers;
  if (ls.length === 0) return 0;
  if (y <= SURFACE_H) return ls[0]!.startDepth;
  const last = ls.length - 1;
  const i = Math.min(last, Math.floor((y - SURFACE_H) / LAYER_H));
  const l = ls[i]!;
  let f = (y - SURFACE_H - i * LAYER_H) / LAYER_H;
  if (i < last) f = Math.min(1, f);
  return l.startDepth + f * layerSpan(l);
}

function slotRect(g: Grid, idx: number): Rect {
  return {
    x: g.x + (idx % g.cols) * SLOT,
    y: g.y + Math.floor(idx / g.cols) * SLOT,
    w: SLOT,
    h: SLOT,
  };
}

export function layoutWorld(s: GameState, c: Content): WorldLayout {
  const frontierY = depthToY(s.depth, c);
  const lastTop = SURFACE_H + (c.layers.length - 1) * LAYER_H;
  const lastH = Math.max(LAYER_H, frontierY - lastTop + LAYER_H);
  const height = c.layers.length === 0 ? SURFACE_H : lastTop + lastH;
  const digFace: Rect = { x: SHAFT_X - 96, y: frontierY - 96, w: 192, h: 96 };

  const layers = c.layers.map((l, i) => ({
    id: l.id,
    rect: {
      x: 0,
      y: SURFACE_H + i * LAYER_H,
      w: WORLD_W,
      h: i === c.layers.length - 1 ? lastH : LAYER_H,
    },
    unlocked: s.depth >= l.startDepth,
  }));
  const layerIndex = new Map(c.layers.map((l, i) => [l.id, i]));
  const defs = new Map<string, MachineDef>(c.machines.map((m) => [m.id, m]));

  const gridFor = (layer: string, def: MachineDef): Grid | null => {
    if (layer === "frontier") {
      return { x: SHAFT_X + 112, y: frontierY - 2 * SLOT, cols: 4, rows: 2 };
    }
    if (layer === "surface") {
      if (def.stage === "ship") return { x: 480, y: 48, cols: 6, rows: 2 };
      if (def.stage === "cat") return { x: 1000, y: 48, cols: 6, rows: 2 };
      return null;
    }
    const li = layerIndex.get(layer);
    const zi = LAYER_STAGES.indexOf(def.stage);
    if (li === undefined || zi < 0) return null;
    return {
      x: ZONE_X0 + zi * ZONE_W,
      y: SURFACE_H + li * LAYER_H + GRID_TOP,
      cols: COLS,
      rows: ROWS,
    };
  };

  const slots = new Map<number, Rect>();
  const groups = new Map<string, { layer: string; stage: string; grid: Grid; n: number }>();
  const sorted = [...s.machines].sort((a, b) => a.id - b.id);
  for (const m of sorted) {
    const def = defs.get(m.type);
    if (!def) continue;
    const grid = gridFor(m.layer, def);
    if (!grid) continue;
    const key = `${m.layer}\u0000${def.stage}`;
    let g = groups.get(key);
    if (!g) {
      g = { layer: m.layer, stage: def.stage, grid, n: 0 };
      groups.set(key, g);
    }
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
      at: { x: g.grid.x, y: g.grid.y + g.grid.rows * SLOT + 8, w: g.grid.cols * SLOT, h: 24 },
    });
  }

  return {
    width: WORLD_W,
    height,
    surface: { x: 0, y: 0, w: WORLD_W, h: SURFACE_H },
    layers,
    shaftX: SHAFT_X,
    frontierY,
    digFace,
    slots,
    overflow,
  };
}
