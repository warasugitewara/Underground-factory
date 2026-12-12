// 地底のワーム（C6）。岩から顔を出してうねる、節のある虫。金色のワームは色だけ違う。
import type { SpriteDef } from "../types";
import { AMBER, make, type Shades } from "./draw";

const PINK: Shades = ["p", "R", "r"];

function worm(name: string, body: Shades): SpriteDef {
  return make(name, 16, 12, 2, 3, (c, i) => {
    // 尾から頭へ4つの節。コマごとに上下へうねる
    const ys = i === 0 ? [7, 6, 7, 5] : [6, 7, 6, 6];
    for (let k = 0; k < 4; k++) c.disc(2.5 + k * 3.2, ys[k]!, k === 3 ? 2.6 : 2.2, body);
    const hy = ys[3]!;
    c.px(13, hy - 1, "e").px(11, hy - 1, "e");
    c.px(12, hy + 1, "k");
  });
}

export const extraSprites: SpriteDef[] = [worm("worm", PINK), worm("worm-gold", AMBER)];
