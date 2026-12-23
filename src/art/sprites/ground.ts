import type { LayerDef } from "../../content/types";
import { mapRgb, toHex } from "../color";
import type { SpriteDef } from "../types";
import { make, type Canvas } from "./draw";

/** 明るさを f 倍にした色。 */
const shade = (rgb: number, f: number): string => mapRgb(toHex(rgb), (v) => v * f);

// 決定的な疑似乱数（層ごと・バリエーションごとに固定）
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 地面のタイル1枚。色は「1」地・「2」まだら・「3」明るい・「4」暗い・「5」光る粒。 */
function tile(c: Canvas, rnd: () => number): void {
  const int = (n: number) => Math.floor(rnd() * n);
  c.rect(0, 0, 16, 16, "1");
  // 2 色目のまだら
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) if (rnd() < 0.28) c.px(x, y, "2");
  }
  // 小石（左上が明るく右下が暗い）
  for (let n = 0; n < 4; n++) {
    const x = 1 + int(13);
    const y = 1 + int(13);
    c.hline(x, y, 2, "3");
    c.px(x, y + 1, "1").px(x + 1, y + 1, "4");
  }
  // 暗い割れ目
  for (let n = 0; n < 3; n++) {
    const x = int(14);
    const y = int(15);
    c.hline(x, y, 2, "4");
  }
  // 光る粒
  const y = int(16);
  c.px(int(16), y, "5");
}

/** 層の色から 16x16 の地面タイルを 2 バリエーション作る（frames[0], frames[1]）。 */
export function groundSprite(layer: LayerDef, seed: number): SpriteDef {
  const draw = (c: Canvas, v: number) => tile(c, lcg(seed * 7919 + v * 104729 + 17));
  return {
    ...make(`ground-${layer.id}`, 16, 16, 2, 0, draw, false),
    palette: {
      "1": toHex(layer.color),
      "2": toHex(layer.colorAlt),
      "3": shade(layer.color, 1.35),
      "4": shade(layer.colorAlt, 0.72),
      "5": shade(layer.color, 1.7),
    },
  };
}
