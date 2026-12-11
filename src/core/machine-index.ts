import type { Content, Stage } from "../content";
import { tierOf, tierUnits } from "./tier";
import type { GameState, MachineInstance } from "./types";

/** 改良型（ティア2）と上位型（ティア3）の機械の数（台数分ではなく、機械の数）。 */
export type TierCounts = readonly [t2: number, t3: number];

/**
 * 機械の台数の索引（s.machines から作る。セーブしない）。種類ごと・置き場ごとの台数を持ち、
 * 台数を数えるたびに全部の機械をなめなくて済むようにする。
 * 台数はすべて「台数分」：改良型は10台、上位型は100台と数える（値段・生産・実績などのゲームの数え方）。
 */
export interface MachineIndex {
  /** 種類 → 置き場（層 id または 'surface' / 'frontier'）→ 台数分（1 以上だけ）。 */
  readonly byType: ReadonlyMap<string, ReadonlyMap<string, number>>;
  /** 種類 → 置き場を問わない台数分。 */
  readonly totals: ReadonlyMap<string, number>;
  /** 種類 → 置き場 → 改良型・上位型の機械の数（まとめた機械のある種類・置き場だけ）。 */
  readonly tiered: ReadonlyMap<string, ReadonlyMap<string, TierCounts>>;
  /** 全部の機械の台数分の合計（定義の無い種類も数える）。 */
  readonly units: number;
  /** 索引の中身が変わるたびに変わる番号（別の配列の索引とも重ならない）。 */
  readonly version: number;
}

interface Entry extends MachineIndex {
  byType: Map<string, Map<string, number>>;
  totals: Map<string, number>;
  tiered: Map<string, Map<string, [number, number]>>;
  units: number;
  version: number;
  /** 索引に入れた台数と、その最後の機械（配列の後ろに足されたか、作り直すかを見分ける）。 */
  n: number;
  last: MachineInstance | undefined;
}

/** 機械の配列ごとの索引。配列が捨てられれば索引も消える。 */
const cache = new WeakMap<MachineInstance[], Entry>();
let serial = 0;

function add(e: Entry, m: MachineInstance): void {
  const tier = tierOf(m);
  const u = tierUnits(tier);
  let byLayer = e.byType.get(m.type);
  if (!byLayer) e.byType.set(m.type, (byLayer = new Map()));
  byLayer.set(m.layer, (byLayer.get(m.layer) ?? 0) + u);
  e.totals.set(m.type, (e.totals.get(m.type) ?? 0) + u);
  e.units += u;
  if (tier === 1) return;
  let tl = e.tiered.get(m.type);
  if (!tl) e.tiered.set(m.type, (tl = new Map()));
  let n = tl.get(m.layer);
  if (!n) tl.set(m.layer, (n = [0, 0]));
  n[tier - 2]!++;
}

/**
 * s.machines の索引。ゲームの機械は後ろに足す（buyMachine）か、配列ごと差し替える（移転・読み込み・
 * はじめから・まとめる：mergeMachines）だけなので、足された分だけ索引に足し、それ以外（短くなった・最後の機械が違う）なら作り直す。
 * 配列の途中の機械を書き換えたときは気づけない（ゲームはそうしない）。
 */
export function machineIndex(s: GameState): MachineIndex {
  const arr = s.machines;
  const e = cache.get(arr);
  if (e && e.n <= arr.length && (e.n === 0 || arr[e.n - 1] === e.last)) {
    if (e.n === arr.length) return e;
    for (let i = e.n; i < arr.length; i++) add(e, arr[i]!);
    e.n = arr.length;
    e.last = arr[arr.length - 1];
    e.version = ++serial;
    return e;
  }
  const fresh: Entry = {
    byType: new Map(),
    totals: new Map(),
    tiered: new Map(),
    units: 0,
    version: ++serial,
    n: arr.length,
    last: arr[arr.length - 1],
  };
  for (const m of arr) add(fresh, m);
  cache.set(arr, fresh);
  return fresh;
}

/** 種類 type の台数分。layer を渡すとその置き場の分だけ。 */
export function countOf(s: GameState, type: string, layer?: string): number {
  const idx = machineIndex(s);
  if (layer === undefined) return idx.totals.get(type) ?? 0;
  return idx.byType.get(type)?.get(layer) ?? 0;
}

/**
 * 置き場 layer にある、工程 stage の機械の台数分（定義の無い種類は数えない）。
 * 種類×置き場の索引から、その工程の種類の分を足す（種類の数だけの手間）。
 */
export function stageCountAt(s: GameState, c: Content, layer: string, stage: Stage): number {
  const idx = machineIndex(s);
  let n = 0;
  for (const d of c.machines) {
    if (d.stage === stage) n += idx.byType.get(d.id)?.get(layer) ?? 0;
  }
  return n;
}

/** 全部の機械の台数分（実績の「機械を◯台置く」など）。 */
export function unitTotal(s: GameState): number {
  return machineIndex(s).units;
}

/**
 * 置き場 layer の種類 type の、ティアごとの機械の数 [ティア1, 改良型, 上位型]（台数分ではない）。
 * まとめられる組の数を、機械の一覧をなめずに求めるのに使う。
 */
export function tierCountsAt(s: GameState, type: string, layer: string): [number, number, number] {
  const idx = machineIndex(s);
  const units = idx.byType.get(type)?.get(layer) ?? 0;
  const [t2, t3] = idx.tiered.get(type)?.get(layer) ?? [0, 0];
  return [units - tierUnits(2) * t2 - tierUnits(3) * t3, t2, t3];
}
