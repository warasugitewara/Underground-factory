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
/** 層の中の工程ごとの機械グリッド：x = ZONE_X0 + i*ZONE_W、幅 COLS*SLOT、層の上端から GRID_TOP。 */
export const ZONE_X0 = 480;
export const ZONE_W = 360;
export const LAYER_STAGES = ["mine", "transport", "smelt", "power"] as const satisfies Stage[];
export const GRID_TOP = 48;

/** 地上の地面の高さ（建物と地上の機械の足もと）。 */
export const GROUND_Y = SURFACE_H - 12;
/** 地上の固定の建物（32x32 を 2 倍＝64px）。 */
const spot = (x: number): Rect => ({ x, y: GROUND_Y - 64, w: 64, h: 64 });
export const SURFACE_SPOTS = {
  hq: spot(160),
  depot: spot(256),
  catHouse: spot(CAT_HOUSE.x + 128),
} as const;

interface Grid {
  x: number;
  y: number;
  cols: number;
  rows: number;
  /** true なら 2 列目以降は上へ積む（地上で地面に立たせるため。y は 1 列目の上端）。 */
  up?: boolean;
}
/** 地上の機械：出荷は固定の出荷所の右、猫用は猫小屋の右。地面の上に 1 列、あふれたら上の段。 */
export const SURFACE_GRID = {
  ship: {
    x: SURFACE_SPOTS.depot.x + SURFACE_SPOTS.depot.w + 16,
    y: GROUND_Y - SLOT,
    cols: 16,
    rows: 2,
    up: true,
  },
  cat: {
    x: SURFACE_SPOTS.catHouse.x + SURFACE_SPOTS.catHouse.w + 8,
    y: GROUND_Y - SLOT,
    cols: 3,
    rows: 2,
    up: true,
  },
} as const satisfies Record<string, Grid>;

/** 掘削の最前線の岩の大きさ。 */
const FACE_W = 192;
const FACE_H = 96;
/** 最前線の岩の下端の最小値：浅いうちも岩と掘削機の部屋が地上（空）にはみ出さないように。 */
export const FACE_MIN_BOTTOM = SURFACE_H + 32 + FACE_H;
/** 最前線の掘削機グリッド（岩の右、2 段）。 */
export const FRONTIER_GRID_X = SHAFT_X + 112;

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
    y: g.y + (g.up ? -1 : 1) * Math.floor(idx / g.cols) * SLOT,
    w: SLOT,
    h: SLOT,
  };
}

export function layoutWorld(s: GameState, c: Content): WorldLayout {
  const frontierY = depthToY(s.depth, c);
  const lastTop = SURFACE_H + (c.layers.length - 1) * LAYER_H;
  const lastH = Math.max(LAYER_H, frontierY - lastTop + LAYER_H);
  const height = c.layers.length === 0 ? SURFACE_H : lastTop + lastH;
  const faceBottom = Math.max(frontierY, FACE_MIN_BOTTOM);
  const digFace: Rect = { x: SHAFT_X - FACE_W / 2, y: faceBottom - FACE_H, w: FACE_W, h: FACE_H };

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
      return { x: FRONTIER_GRID_X, y: faceBottom - 2 * SLOT, cols: 4, rows: 2 };
    }
    if (layer === "surface") {
      if (def.stage === "ship") return SURFACE_GRID.ship;
      if (def.stage === "cat") return SURFACE_GRID.cat;
      return null;
    }
    const li = layerIndex.get(layer);
    const zi = (LAYER_STAGES as readonly Stage[]).indexOf(def.stage);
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
      at: {
        x: g.grid.x,
        // 上へ積むグリッド（地上）は最上段のさらに上、それ以外はグリッドの下
        y: g.grid.up ? g.grid.y - (g.grid.rows - 1) * SLOT - 28 : g.grid.y + g.grid.rows * SLOT + 8,
        w: g.grid.cols * SLOT,
        h: 24,
      },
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
