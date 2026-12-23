import { PALETTE, OUTLINE } from "../palette";
import type { SpriteDef } from "../types";

/** 明・中・暗の 3 色（パレットの文字）。 */
export type Shades = [hi: string, mid: string, lo: string];

/** 文字グリッドに図形を描く小さな道具。描いたあと outline() で 1px の縁取りを付ける。 */
export class Canvas {
  private readonly g: string[][];
  constructor(
    private readonly w: number,
    private readonly h: number,
  ) {
    this.g = Array.from({ length: h }, () => Array<string>(w).fill("."));
  }
  px(x: number, y: number, ch: string): this {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.g[y]![x] = ch;
    return this;
  }
  /** 同じ色の点をいくつか。 */
  dots(ch: string, ...points: [x: number, y: number][]): this {
    for (const [x, y] of points) this.px(x, y, ch);
    return this;
  }
  get(x: number, y: number): string {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.g[y]![x]! : ".";
  }
  rect(x: number, y: number, w: number, h: number, ch: string): this {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, ch);
    return this;
  }
  hline(x: number, y: number, w: number, ch: string): this {
    return this.rect(x, y, w, 1, ch);
  }
  vline(x: number, y: number, h: number, ch: string): this {
    return this.rect(x, y, 1, h, ch);
  }
  /** 左上から光が当たる面。上と左がハイライト、下と右が影。 */
  bevel(x: number, y: number, w: number, h: number, [hi, mid, lo]: Shades): this {
    this.rect(x, y, w, h, mid);
    if (w >= 3 && h >= 3) {
      this.hline(x, y, w - 1, hi).vline(x, y, h - 1, hi);
      this.hline(x + 1, y + h - 1, w - 1, lo).vline(x + w - 1, y + 1, h - 1, lo);
    } else if (h >= 2) {
      this.hline(x, y, w, hi).hline(x, y + h - 1, w, lo);
    }
    return this;
  }
  /** 円（中心は小数可）。左上が明るく右下が暗い。 */
  disc(cx: number, cy: number, r: number, [hi, mid, lo]: Shades): this {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy > r * r + 0.3) continue;
        const k = (dx + dy) / r;
        this.px(x, y, k < -0.55 ? hi : k > 0.5 ? lo : mid);
      }
    }
    return this;
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, [hi, mid, lo]: Shades): this {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x - cx) / rx;
        const dy = (y - cy) / ry;
        if (dx * dx + dy * dy > 1.05) continue;
        this.px(x, y, dy < -0.45 ? hi : dy > 0.5 ? lo : mid);
      }
    }
    return this;
  }
  line(x0: number, y0: number, x1: number, y1: number, ch: string): this {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) {
      this.px(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), ch);
    }
    return this;
  }
  /** 透明マスで描画済みのマスに隣接するものを縁取り色にする。 */
  outline(ch: string = OUTLINE): this {
    const add: [number, number][] = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.g[y]![x]! !== ".") continue;
        const solid = (a: number, b: number) => this.get(a, b) !== "." && this.get(a, b) !== ch;
        if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
          add.push([x, y]);
        }
      }
    }
    for (const [x, y] of add) this.g[y]![x] = ch;
    return this;
  }
  rows(): string[] {
    return this.g.map((r) => r.join(""));
  }
}

export const METAL: Shades = ["M", "m", "n"];
export const DARK_METAL: Shades = ["m", "n", "q"];
export const WOOD: Shades = ["W", "w", "v"];
export const STONE: Shades = ["S", "s", "q"];
export const DARK_STONE: Shades = ["s", "q", "n"];
/** 遺跡の石（古代の機械）。 */
export const RUIN: Shades = ["X", "x", "n"];
export const BRICK: Shades = ["B", "B", "D"];
export const AMBER: Shades = ["A", "a", "b"];
export const TEAL: Shades = ["T", "t", "u"];
export const RED: Shades = ["R", "r", "D"];
export const PINK: Shades = ["p", "R", "r"];
export const FUR: Shades = ["C", "c", "d"];
export const ORE: Shades = ["Y", "y", "z"];

export function sprite(name: string, w: number, h: number, frames: string[][], fps = 0): SpriteDef {
  return { name, w, h, palette: { ...PALETTE }, frames, fps };
}

/** n コマを fn(c, i) で作る。 */
export function make(
  name: string,
  w: number,
  h: number,
  n: number,
  fps: number,
  fn: (c: Canvas, i: number) => void,
  autoOutline = true,
): SpriteDef {
  const frames: string[][] = [];
  for (let i = 0; i < n; i++) {
    const c = new Canvas(w, h);
    fn(c, i);
    if (autoOutline) c.outline();
    frames.push(c.rows());
  }
  return sprite(name, w, h, frames, fps);
}
