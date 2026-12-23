import type { Content, MachineDef, Stage } from "../content/types";
import { machineIndex, type MachineIndex } from "../core/machine-index";
import { tierOf, unitsOf } from "../core/tier";
import type { GameState, MachineInstance } from "../core/types";

/**
 * 世界の幅は 1280px の PC でショップの左（拡大縮小の列まで）に収まる 896px。
 * 左から：縦穴と最前線の岩 → 層の広間（採掘 → 運搬 → 精錬、右端に電力）。
 */
export const TILE = 16,
  WORLD_W = 896,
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
  /** reach：その層のベルトがどこまで伸びるか（beltReach）。 */
  layers: Array<{ id: string; rect: Rect; unlocked: boolean; reach: BeltReach }>;
  shaftX: number;
  frontierY: number;
  digFace: Rect;
  /** 最前線の岩の上の部屋（縦穴の底。掘削機が立つ）。 */
  digChamber: Rect;
  slots: Map<number, Rect>;
  /**
   * 並べきれない分の「×N」。align は at の中で文字を寄せる側：地下の部屋と最前線は右（end）。
   * 地上はグリッドの左上（start）：右上だと隣の猫小屋の「押すと家に入れる」と続けて読めてしまう。
   */
  overflow: Array<{
    layer: string;
    stage: string;
    count: number;
    at: Rect;
    align: "start" | "end";
  }>;
}

export const SLOT = 3 * TILE; // 48
/** 層の機械グリッドの段数（列数は工程ごと：ZONES）。 */
export const ROWS = 4;
export const SHAFT_X = 96;
/** 地上の右端の猫の区画（猫小屋・自動給餌機・歩く猫）。 */
export const CAT_HOUSE: Rect = { x: 624, y: 0, w: WORLD_W - 624, h: SURFACE_H };
/** 層の中の工程。左から流れの順（採掘 → 運搬 → 精錬）、電力は流れの外なので右端。 */
export const LAYER_STAGES = ["mine", "transport", "smelt", "power"] as const satisfies Stage[];
export type LayerStage = (typeof LAYER_STAGES)[number];
/**
 * 区画を持たない層の工程の置き場（鉱石処理 I1）：処理の機械は精錬の区画に（精錬の手前の工程）、
 * 材料を作る機械は電力の区画に（流れの外で、全層に送る）、それぞれの工程の機械と同じグリッドに並べる。
 */
export const SHARED_ZONE: Readonly<Partial<Record<Stage, LayerStage>>> = {
  process: "smelt",
  material: "power",
};
/** 工程 stage の機械を並べる区画（層の中に置けない工程なら undefined）。 */
export function zoneOf(stage: Stage): LayerStage | undefined {
  return (LAYER_STAGES as readonly Stage[]).includes(stage)
    ? (stage as LayerStage)
    : SHARED_ZONE[stage];
}
/**
 * 層のベルトがどこまで伸びるか（Ruling AY 5）：none = 流れの機械（採掘・運搬・精錬・処理）が無い
 * （ベルトを描かない）、transport = 精錬・処理の機械が無い（運搬の区画の端で折り返す）、
 * smelt = 精錬の区画まで（いままでどおり）。
 */
export type BeltReach = "none" | "transport" | "smelt";
const LINE_STAGES: ReadonlySet<Stage> = new Set(["mine", "transport", "smelt", "process"]);

/** 置き場 layer のベルトの長さ（台数の索引から。機械を1台ずつなめない）。 */
export function beltReach(s: GameState, c: Content, layer: string): BeltReach {
  return reachIn(machineIndex(s), c, layer);
}

function reachIn(idx: MachineIndex, c: Content, layer: string): BeltReach {
  let reach: BeltReach = "none";
  for (const d of c.machines) {
    if (!LINE_STAGES.has(d.stage) || !(idx.byType.get(d.id)?.get(layer) ?? 0)) continue;
    if (d.stage === "smelt" || d.stage === "process") return "smelt";
    reach = "transport";
  }
  return reach;
}

/** 最初の区画（採掘）の左端と、区画どうしの隙間（工程の見出しの間に矢印を描く）。 */
export const ZONE_X0 = 216;
export const ZONE_GAP = 40;
const ZONE_COLS: Record<LayerStage, number> = { mine: 3, transport: 3, smelt: 3, power: 2 };
export interface Zone {
  x0: number;
  x1: number;
  cols: number;
}
/** 工程ごとの機械グリッドの x 範囲（幅 = cols × SLOT）。 */
export const ZONES: Readonly<Record<LayerStage, Zone>> = (() => {
  const out = {} as Record<LayerStage, Zone>;
  let x = ZONE_X0;
  for (const st of LAYER_STAGES) {
    const cols = ZONE_COLS[st];
    out[st] = { x0: x, x1: x + cols * SLOT, cols };
    x += cols * SLOT + ZONE_GAP;
  }
  return out;
})();
/** 層の上端から：層の名前の行、工程の見出しの行、機械グリッドの上端。 */
export const NAME_Y = 22;
export const HEADER_Y = 52;
export const GRID_TOP = 72;

/** 地上の地面の高さ（建物と地上の機械の足もと）。 */
export const GROUND_Y = SURFACE_H - 12;
/** 工場都市の建物の並びの左端と間隔（CITY_SPOTS）。 */
const CITY_X0 = 168;
const CITY_STEP = 84;
/** 地上の固定の建物（32x32 を 2 倍＝64px）。 */
const spot = (x: number): Rect => ({ x, y: GROUND_Y - 64, w: 64, h: 64 });
export const SURFACE_SPOTS = {
  hq: spot(160),
  depot: spot(240),
  catHouse: spot(CAT_HOUSE.x + 16),
} as const;
/**
 * 工房（I6）を建てたら地上に出る建物（飾りだけ）。猫小屋の左どなり：出荷の機械の列の右端と
 * 猫小屋のあいだ。右の少しは猫小屋の後ろに隠れる。
 */
export const SURFACE_WORKSHOP: Rect = { ...spot(CAT_HOUSE.x - 24), w: 48 };
/**
 * 工場都市（Ruling AW）の5つの建物の場所（飾りだけ）。本社の列の後ろに、縦穴のやぐらの旗より右から
 * 左→右へ並べる。どれも工房（猫小屋の左どなり）と猫小屋より左で、縦穴にはかからない。
 * 絵は幅 40 を 2 倍（80px）、高さは建物ごと（下は地面にそろえる）。下のほうは本社の列に隠れる。
 */
export const CITY_SPOTS: readonly Rect[] = [0, 1, 2, 3, 4].map((i) => ({
  x: CITY_X0 + i * CITY_STEP,
  y: 0,
  w: 80,
  h: GROUND_Y,
}));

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
    cols: 6,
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

/** 掘削の最前線の岩の大きさ（縦穴の真下、中心が SHAFT_X）。 */
export const FACE_W = 192;
export const FACE_H = 96;
/** 掘削機のグリッド：岩の上に 4 列、あふれたら上の段（2 段まで）。 */
export const FRONTIER_COLS = 4;
export const FRONTIER_ROWS = 2;
/** 岩の上の部屋の高さ（掘削機 2 段と天井）。 */
export const CHAMBER_H = FRONTIER_ROWS * SLOT + 16;
/** 最前線の岩の下端の最小値：浅いうちも岩と掘削機の部屋が地上（空）にはみ出さないように。 */
export const FACE_MIN_BOTTOM = SURFACE_H + 16 + CHAMBER_H + FACE_H;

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

/** 機械のグループ（置き場×工程）。最前線のグリッドだけは深さで動くので、並べた順だけを持つ。 */
interface PlacedGroup {
  layer: string;
  stage: string;
  /** 最前線ならグリッドの位置は深さで決まる（null）。 */
  grid: Grid | null;
  /** グループの機械の数（並べきれない分も含む。まとめた機械も1つ）。 */
  n: number;
  /**
   * 並べきれない機械の台数分（改良型は10台、上位型は100台と数える）。あふれの「+◯」に出す
   * （遊ぶ人は機械の台数として読むので、描かない改良型1つは10台）。
   */
  hidden: number;
  /** 最前線：並べる機械の id（グリッドの順）。 */
  ids: number[];
}

/**
 * 機械の並べ方（深さに関係しない部分）。層と地上の機械の四角、最前線の機械の並び、
 * あふれた数。機械が変わったときだけ作り直す（machinePlacement）。
 */
export interface MachinePlacement {
  /** 層・地上の機械の四角。 */
  fixed: ReadonlyMap<number, Rect>;
  /** 見つけた順のグループ（上位の機械から見た順。あふれの表示の順）。 */
  groups: readonly PlacedGroup[];
  /** 層ごとのベルトの長さ（beltReach）。深さでは変わらないので機械が変わったときだけ。 */
  reach: ReadonlyMap<string, BeltReach>;
}

const FRONTIER_GRID = { cols: FRONTIER_COLS, rows: FRONTIER_ROWS };

function placeMachines(s: GameState, c: Content): MachinePlacement {
  const layerIndex = new Map(c.layers.map((l, i) => [l.id, i]));
  const defs = new Map<string, MachineDef>(c.machines.map((m) => [m.id, m]));

  /** 置き場のグリッド。最前線は深さで動くので null（列と段は FRONTIER_GRID）。 */
  const gridFor = (layer: string, def: MachineDef): Grid | null | undefined => {
    if (layer === "frontier") return null;
    if (layer === "surface") {
      if (def.stage === "ship") return SURFACE_GRID.ship;
      if (def.stage === "cat") return SURFACE_GRID.cat;
      return undefined;
    }
    const li = layerIndex.get(layer);
    const zone = zoneOf(def.stage);
    if (li === undefined || zone === undefined) return undefined;
    const z = ZONES[zone];
    return {
      x: z.x0,
      y: SURFACE_H + li * LAYER_H + GRID_TOP,
      cols: z.cols,
      rows: ROWS,
    };
  };

  const fixed = new Map<number, Rect>();
  const groups = new Map<string, PlacedGroup>();
  // 置き場×工程の中では上位から：機械の種類の上のもの（content の並びで後ろ＝あとで出る機械）、
  // 同じ種類ならまとめたティアの高いもの、そのあとは slot・id の順（買った順）。プレイヤーの声
  // 「買った順にぐちゃぐちゃに並ぶより上位から順に」から。あふれて「×N」になるのは下位の機械になる。
  const rank = new Map(c.machines.map((m, i) => [m.id, i]));
  const rankOf = (m: MachineInstance) => rank.get(m.type) ?? -1;
  const sorted = [...s.machines].sort(
    (a, b) => rankOf(b) - rankOf(a) || tierOf(b) - tierOf(a) || a.slot - b.slot || a.id - b.id,
  );
  for (const m of sorted) {
    const def = defs.get(m.type);
    if (!def) continue;
    const grid = gridFor(m.layer, def);
    if (grid === undefined) continue;
    // 層の中では区画ごと（鉱石処理の機械は精錬・電力の区画を一緒に使う）
    const stage =
      (m.layer !== "surface" && m.layer !== "frontier" && zoneOf(def.stage)) || def.stage;
    const key = `${m.layer}\u0000${stage}`;
    let g = groups.get(key);
    if (!g) {
      g = { layer: m.layer, stage, grid, n: 0, hidden: 0, ids: [] };
      groups.set(key, g);
    }
    const size = grid ?? FRONTIER_GRID;
    if (g.n < size.cols * size.rows) {
      if (grid) fixed.set(m.id, slotRect(grid, g.n));
      else g.ids.push(m.id);
    } else g.hidden += unitsOf(m);
    g.n++;
  }
  const idx = machineIndex(s);
  const reach = new Map(c.layers.map((l) => [l.id, reachIn(idx, c, l.id)]));
  return { fixed, groups: [...groups.values()], reach };
}

const placements = new WeakMap<
  GameState["machines"],
  { version: number; c: Content; placement: MachinePlacement }
>();

/**
 * 機械の並べ方。機械の索引の版（machineIndex）が変わったときだけ作り直す
 * （掘っているあいだ、毎回すべての機械を並べ替えないように）。
 */
export function machinePlacement(s: GameState, c: Content): MachinePlacement {
  const version = machineIndex(s).version;
  const hit = placements.get(s.machines);
  if (hit && hit.version === version && hit.c === c) return hit.placement;
  const placement = placeMachines(s, c);
  placements.set(s.machines, { version, c, placement });
  return placement;
}

/** 深さだけで決まる世界の枠（機械の並べ方を読まない。HUD が毎秒10回読んでも軽い）。 */
export interface WorldFrame {
  height: number;
  frontierY: number;
  /** いちばん下の層の高さ（最前線に合わせて伸びる）。 */
  lastH: number;
  digFace: Rect;
  digChamber: Rect;
}

export function worldFrame(s: GameState, c: Content): WorldFrame {
  const frontierY = depthToY(s.depth, c);
  const lastTop = SURFACE_H + (c.layers.length - 1) * LAYER_H;
  const lastH = Math.max(LAYER_H, frontierY - lastTop + LAYER_H);
  const height = c.layers.length === 0 ? SURFACE_H : lastTop + lastH;
  const faceBottom = Math.max(frontierY, FACE_MIN_BOTTOM);
  const digFace: Rect = { x: SHAFT_X - FACE_W / 2, y: faceBottom - FACE_H, w: FACE_W, h: FACE_H };
  const digChamber: Rect = { x: digFace.x, y: digFace.y - CHAMBER_H, w: FACE_W, h: CHAMBER_H };
  return { height, frontierY, lastH, digFace, digChamber };
}

export function layoutWorld(s: GameState, c: Content): WorldLayout {
  const { height, frontierY, lastH, digFace, digChamber } = worldFrame(s, c);

  // 機械の並べ方は機械が変わったときだけ。深さで動く最前線のグリッドだけをここで置く
  const placement = machinePlacement(s, c);
  const layers = c.layers.map((l, i) => ({
    id: l.id,
    rect: {
      x: 0,
      y: SURFACE_H + i * LAYER_H,
      w: WORLD_W,
      h: i === c.layers.length - 1 ? lastH : LAYER_H,
    },
    unlocked: s.depth >= l.startDepth,
    reach: placement.reach.get(l.id) ?? ("none" as const),
  }));

  const frontierGrid: Grid = {
    x: digFace.x,
    y: digFace.y - SLOT,
    cols: FRONTIER_COLS,
    rows: FRONTIER_ROWS,
    up: true,
  };
  const slots = new Map(placement.fixed);
  const overflow: WorldLayout["overflow"] = [];
  for (const g of placement.groups) {
    const grid = g.grid ?? frontierGrid;
    if (!g.grid) g.ids.forEach((id, i) => slots.set(id, slotRect(grid, i)));
    const cap = grid.cols * grid.rows;
    if (g.n <= cap) continue;
    overflow.push({
      layer: g.layer,
      stage: g.stage,
      count: g.hidden,
      at: {
        x: grid.x,
        // 上へ積むグリッド（地上）は最上段のさらに上、それ以外はグリッドの下
        y: grid.up ? grid.y - (grid.rows - 1) * SLOT - 28 : grid.y + grid.rows * SLOT + 8,
        w: grid.cols * SLOT,
        h: 24,
      },
      align: g.layer === "surface" ? "start" : "end",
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
    digChamber,
    slots,
    overflow,
  };
}

/** いま描いている配置。深さか機械が変わったときだけ計算し直す（refresh は毎フレーム呼んでよい）。 */
export class LiveLayout {
  /** 最後に計算したもの＝いま画面に出ているもの。 */
  current: WorldLayout;
  /** current を計算したときの状態。 */
  private of = { s: null as GameState | null, depth: 0, machines: 0, nextId: 0 };

  constructor(
    private readonly game: { state: GameState },
    private readonly c: Content,
  ) {
    this.current = this.refresh();
  }

  refresh(): WorldLayout {
    const s = this.game.state;
    const { of } = this;
    if (
      s === of.s &&
      s.depth === of.depth &&
      s.machines.length === of.machines &&
      s.nextMachineId === of.nextId
    )
      return this.current;
    this.of = { s, depth: s.depth, machines: s.machines.length, nextId: s.nextMachineId };
    this.current = layoutWorld(s, this.c);
    return this.current;
  }
}

/** ワールド座標の点の下にある（マップに描かれている）機械。「×N」にまとめた分は当たらない。 */
export function machineAt(
  layout: WorldLayout,
  s: GameState,
  p: { x: number; y: number },
): MachineInstance | null {
  for (const m of s.machines) {
    const r = layout.slots.get(m.id);
    if (r && p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h) return m;
  }
  return null;
}
