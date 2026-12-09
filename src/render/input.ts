// マップの入力（ドラッグ・ホイール・ピンチ・タップ）を「ジェスチャ」に解釈する純関数と、
// ポインタイベントからスナップショットを作る小さな追跡器。DOM にも pixi にも依存しない。

export type Gesture =
  | { kind: "pan"; dx: number; dy: number }
  | { kind: "zoom"; factor: number; at: { x: number; y: number } }
  | { kind: "tap"; at: { x: number; y: number } };

/** 押している 1 本の指（マウス）。start は押した位置。座標はすべて画面 px。 */
export interface TrackedPointer {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
}
/**
 * ある瞬間の押下状態。
 * travel: このジェスチャ中に、どれかの指が押した位置から離れた最大距離（px）。
 * multi: このジェスチャ中に 2 本以上が同時に触れたことがある。
 */
export interface PointerSnapshot {
  pointers: TrackedPointer[];
  travel: number;
  multi: boolean;
}

/** これ未満の移動で離したらタップ。 */
export const TAP_SLOP = 6;
/** Ctrl＋ホイール 1 単位あたりの拡大率の指数。 */
const WHEEL_ZOOM_K = 0.002;

export function interpretWheel(e: {
  deltaY: number;
  ctrlKey: boolean;
  x: number;
  y: number;
}): Gesture {
  if (e.ctrlKey) {
    return { kind: "zoom", factor: Math.exp(-e.deltaY * WHEEL_ZOOM_K), at: { x: e.x, y: e.y } };
  }
  // 下へ回す（deltaY > 0）と深い方が見える＝内容は上へ動く。
  return { kind: "pan", dx: 0, dy: -e.deltaY };
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

function samePointers(a: TrackedPointer[], b: TrackedPointer[]): boolean {
  if (a.length !== b.length) return false;
  const ids = new Set(a.map((p) => p.id));
  return b.every((p) => ids.has(p.id));
}

export function interpretPointers(prev: PointerSnapshot, next: PointerSnapshot): Gesture | null {
  const p = prev.pointers;
  const n = next.pointers;

  if (p.length === 2 && samePointers(p, n)) {
    const byId = (list: TrackedPointer[], id: number) => list.find((q) => q.id === id)!;
    const a0 = p[0]!;
    const b0 = p[1]!;
    const a1 = byId(n, a0.id);
    const b1 = byId(n, b0.id);
    const d0 = dist(a0, b0);
    const d1 = dist(a1, b1);
    if (d0 <= 0 || d1 <= 0 || d0 === d1) return null;
    return {
      kind: "zoom",
      factor: d1 / d0,
      at: { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 },
    };
  }

  if (p.length === 1 && samePointers(p, n)) {
    const a = p[0]!;
    const b = n[0]!;
    if (!next.multi && next.travel < TAP_SLOP) return null;
    // しきい値を越えた最初の移動は、押した位置からの差を丸ごと使う（取りこぼさない）。
    const from = !prev.multi && prev.travel < TAP_SLOP ? { x: b.startX, y: b.startY } : a;
    const dx = b.x - from.x;
    const dy = b.y - from.y;
    if (dx === 0 && dy === 0) return null;
    return { kind: "pan", dx, dy };
  }

  if (p.length === 1 && n.length === 0) {
    if (prev.multi || prev.travel >= TAP_SLOP) return null;
    const a = p[0]!;
    return { kind: "tap", at: { x: a.x, y: a.y } };
  }

  return null;
}

/** pointerdown/move/up/cancel を受けて、そのつどジェスチャを返す。 */
export class PointerTracker {
  private pointers = new Map<number, TrackedPointer>();
  private travel = 0;
  private multi = false;

  snapshot(): PointerSnapshot {
    return {
      pointers: [...this.pointers.values()].map((q) => ({ ...q })),
      travel: this.travel,
      multi: this.multi,
    };
  }

  get active(): number {
    return this.pointers.size;
  }

  down(id: number, x: number, y: number): Gesture | null {
    if (this.pointers.size === 0) {
      this.travel = 0;
      this.multi = false;
    }
    this.pointers.set(id, { id, x, y, startX: x, startY: y });
    if (this.pointers.size > 1) this.multi = true;
    return null;
  }

  move(id: number, x: number, y: number): Gesture | null {
    const q = this.pointers.get(id);
    if (!q) return null;
    const prev = this.snapshot();
    q.x = x;
    q.y = y;
    this.travel = Math.max(this.travel, Math.hypot(x - q.startX, y - q.startY));
    return interpretPointers(prev, this.snapshot());
  }

  up(id: number): Gesture | null {
    if (!this.pointers.has(id)) return null;
    const prev = this.snapshot();
    this.pointers.delete(id);
    return interpretPointers(prev, this.snapshot());
  }

  cancel(id: number): Gesture | null {
    this.pointers.delete(id);
    // 取り消されたジェスチャは、残りの指を離してもタップにしない。
    if (this.pointers.size > 0) this.multi = true;
    return null;
  }
}
