import type { SpriteDef } from "./types";

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** w*h*4 の RGBA。'.' と null パレットは透明。 */
export function toRgba(def: SpriteDef, frame: number): Uint8ClampedArray {
  const n = def.frames.length;
  const rows = def.frames[((frame % n) + n) % n]!;
  const out = new Uint8ClampedArray(def.w * def.h * 4);
  for (let y = 0; y < def.h; y++) {
    for (let x = 0; x < def.w; x++) {
      const ch = rows[y]![x]!;
      const col = ch === "." ? null : def.palette[ch];
      if (!col) continue;
      const [r, g, b] = hexToRgb(col);
      const i = (y * def.w + x) * 4;
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 255;
    }
  }
  return out;
}
