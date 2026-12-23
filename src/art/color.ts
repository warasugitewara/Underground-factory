// 色の変換。層の色（LayerDef の color）は 0xrrggbb の数、スプライトのパレットは "#rrggbb" の文字。

/** 0xrrggbb → "#rrggbb"。 */
export const toHex = (rgb: number): string => `#${rgb.toString(16).padStart(6, "0")}`;

/** "#rrggbb" → 赤・緑・青（0〜255）。 */
export function hexToRgb(hex: string): [r: number, g: number, b: number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 赤・緑・青をそれぞれ f で変えた色（0〜255 の整数に丸める）。 */
export function mapRgb(hex: string, f: (v: number) => number): string {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f(v))));
  const [r, g, b] = hexToRgb(hex);
  return toHex((ch(r) << 16) | (ch(g) << 8) | ch(b));
}
