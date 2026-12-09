import type { SpriteDef } from "../types";
import type { LayerDef } from "../../content/types";

function shade(rgb: number, f: number): string {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  const r = ch((rgb >> 16) & 255);
  const g = ch((rgb >> 8) & 255);
  const b = ch(rgb & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

function hex(rgb: number): string {
  return `#${rgb.toString(16).padStart(6, "0")}`;
}

// 決定的な疑似乱数（層ごと・バリエーションごとに固定）
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 層の色から 16x16 の地面タイルを 2 バリエーション作る（frames[0], frames[1]）。 */
export function groundSprite(layer: LayerDef, seed: number): SpriteDef {
  const frames: string[][] = [];
  for (let v = 0; v < 2; v++) {
    const rnd = lcg(seed * 7919 + v * 104729 + 17);
    const g = Array.from({ length: 16 }, () => Array<string>(16).fill("1"));
    // 2 色目のまだら
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) if (rnd() < 0.28) g[y]![x] = "2";
    }
    // 小石（左上が明るく右下が暗い）
    for (let n = 0; n < 4; n++) {
      const x = 1 + Math.floor(rnd() * 13);
      const y = 1 + Math.floor(rnd() * 13);
      g[y]![x] = "3";
      g[y]![x + 1] = "3";
      g[y + 1]![x] = "1";
      g[y + 1]![x + 1] = "4";
    }
    // 暗い割れ目
    for (let n = 0; n < 3; n++) {
      const x = Math.floor(rnd() * 14);
      const y = Math.floor(rnd() * 15);
      g[y]![x] = "4";
      g[y]![x + 1] = "4";
    }
    // 光る粒
    g[Math.floor(rnd() * 16)]![Math.floor(rnd() * 16)] = "5";
    frames.push(g.map((r) => r.join("")));
  }
  return {
    name: `ground-${layer.id}`,
    w: 16,
    h: 16,
    palette: {
      "1": hex(layer.color),
      "2": hex(layer.colorAlt),
      "3": shade(layer.color, 1.35),
      "4": shade(layer.colorAlt, 0.72),
      "5": shade(layer.color, 1.7),
    },
    frames,
    fps: 0,
  };
}
