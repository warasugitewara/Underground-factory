import type { SpriteDef } from "../types";
import {
  AMBER,
  BRICK,
  DARK_METAL,
  DARK_STONE,
  METAL,
  PINK,
  STONE,
  WOOD,
  make,
  type Canvas,
} from "./draw";

function window(c: Canvas, x: number, y: number, w: number, h: number): void {
  c.rect(x - 1, y - 1, w + 2, h + 2, "v");
  c.rect(x, y, w, h, "a");
  c.hline(x, y, w, "A").vline(x, y, h, "A");
  c.vline(x + Math.floor(w / 2), y, h, "b");
}

// 本社：アンテナの先の灯りが点滅する（1こま目は元の絵のまま）
const hq = make("hq", 32, 32, 2, 1.5, (c, i) => {
  // 屋根と煙突
  c.bevel(24, 2, 4, 6, STONE);
  c.line(7, 0, 7, 0, "M");
  c.vline(6, 1, 5, "M");
  c.px(5, 1, "T")
    .px(7, 1, "T")
    .px(6, 0, i ? "R" : "t");
  c.bevel(2, 7, 28, 5, DARK_METAL);
  c.hline(4, 9, 24, "q");
  // 壁
  c.bevel(3, 12, 26, 18, BRICK);
  for (let y = 15; y < 30; y += 3) c.hline(4, y, 24, "D");
  for (let y = 13; y < 29; y += 6) for (let x = 6; x < 28; x += 6) c.px(x, y, "D");
  // 窓
  window(c, 6, 15, 5, 5);
  window(c, 21, 15, 5, 5);
  window(c, 6, 23, 5, 4);
  window(c, 21, 23, 5, 4);
  // 看板とドア
  c.bevel(11, 13, 10, 3, AMBER);
  c.px(13, 14, "k").px(16, 14, "k").px(18, 14, "k");
  c.bevel(12, 20, 8, 10, WOOD);
  c.rect(13, 21, 6, 9, "k");
  c.rect(14, 22, 4, 8, "a");
  c.hline(14, 22, 4, "A");
  c.hline(2, 30, 28, "q");
});

const catHouse = make("cat-house", 32, 32, 1, 0, (c) => {
  // 屋根（三角）
  for (let r = 0; r < 10; r++) {
    const hw = 3 + r * 1.4;
    const x0 = Math.round(16 - hw);
    const x1 = Math.round(16 + hw) - 1;
    for (let x = x0; x <= x1; x++) c.px(x, 3 + r, x < 14 ? "B" : x > 22 ? "D" : "r");
    c.px(x0, 3 + r, "B").px(x1, 3 + r, "D");
  }
  c.hline(2, 13, 28, "D");
  c.hline(1, 12, 29, "r");
  // 壁
  c.bevel(4, 14, 24, 15, WOOD);
  for (let x = 8; x < 28; x += 4) c.vline(x, 15, 13, "v");
  // ドア（ねこ用のアーチ）と灯り
  c.rect(12, 20, 8, 9, "k");
  c.rect(13, 21, 6, 8, "b");
  c.rect(14, 22, 4, 7, "a");
  c.hline(14, 22, 4, "A");
  c.px(13, 21, "k").px(18, 21, "k");
  // ねこの目（のぞいている）
  c.px(15, 26, "A").px(17, 26, "A");
  // まるい窓
  c.disc(8.5, 20, 2.2, AMBER);
  c.disc(23.5, 20, 2.2, AMBER);
  c.px(8, 20, "A");
  // ほね形の看板とクッション
  c.bevel(23, 25, 5, 4, PINK);
  c.hline(3, 29, 26, "q");
  c.px(16, 2, "M");
});

// 出荷所：波が流れ、船が上下に揺れ、クレーンのかぎが上がり下がりする（1こま目は元の絵のまま）
const SHIP_BOB = [0, 0, 1, 1];
const SHIP_HOOK = [7, 8, 9, 8];
const shipDepot = make("ship-depot", 32, 32, 4, 3, (c, i) => {
  const dy = SHIP_BOB[i]!;
  // 水面
  c.rect(0, 26, 32, 6, "l");
  c.hline(0, 26, 32, "L");
  for (let x = 1 - 5 + i; x < 32; x += 5) c.px(x, 28, "L").px(x + 2 - 2 * i, 30, "L");
  // 桟橋
  c.bevel(1, 21, 14, 5, WOOD);
  for (let x = 4; x < 14; x += 4) c.vline(x, 22, 4, "v");
  c.vline(3, 26, 5, "v").vline(12, 26, 5, "v");
  // 木箱
  c.bevel(2, 12, 9, 9, WOOD);
  c.line(3, 13, 9, 19, "v").line(9, 13, 3, 19, "v");
  c.bevel(8, 6, 6, 6, WOOD);
  c.hline(9, 8, 4, "v");
  // クレーン
  c.vline(16, 2, 20, "M");
  c.hline(16, 2, 12, "M");
  c.hline(16, 3, 12, "m");
  const hook = SHIP_HOOK[i]!;
  c.vline(27, 3, hook, "n");
  c.rect(26, 3 + hook, 3, 2, "a");
  c.px(15, 22, "n").px(16, 22, "n").px(17, 22, "n");
  // 船体と帆（dy だけ沈む）
  c.rect(17, 19 + dy, 14, 6 - dy, "R");
  c.hline(17, 19 + dy, 14, "p");
  c.hline(17, 23 + dy, 14, "r");
  if (!dy) c.hline(19, 24, 10, "D");
  c.hline(17, 21 + dy, 14, "h");
  c.vline(23, 7 + dy, 12, "W");
  for (let r = 0; r < 10; r++) c.hline(24, 8 + dy + r, Math.max(1, 6 - Math.floor(r / 2)), "h");
  c.px(23, 6 + dy, "A");
  c.bevel(19, 17 + dy, 4, 2, WOOD);
});

const blastFurnace = make("blast-furnace", 32, 32, 2, 5, (c, i) => {
  // 煙突
  c.bevel(11, 0, 8, 10, STONE);
  c.hline(10, 0, 10, "S");
  c.hline(11, 3, 8, "q").hline(11, 6, 8, "q");
  // パイプ
  c.bevel(21, 6, 3, 22, METAL);
  c.hline(20, 14, 5, "n").hline(20, 22, 5, "n");
  c.px(22, 12, i ? "T" : "t").px(22, 20, i ? "t" : "T");
  // 炉本体
  c.bevel(3, 10, 22, 20, DARK_STONE);
  c.vline(3, 10, 19, "S");
  for (let y = 13; y < 30; y += 4) c.hline(4, y, 20, "n");
  c.hline(3, 16, 22, "m");
  c.hline(3, 26, 22, "m");
  // 炉口
  c.rect(8, 19, 12, 11, "k");
  c.rect(9, 20, 10, 10, "g");
  c.rect(9, 23, 10, 7, "f");
  c.rect(11, 26, 6, 4, "F");
  if (i) {
    c.px(10, 22, "F").px(15, 23, "F").px(17, 22, "f").px(12, 21, "F").px(13, 25, "A");
    c.px(14, 28, "A").px(9, 24, "g");
  } else {
    c.px(11, 22, "F").px(16, 21, "F").px(9, 22, "f").px(14, 24, "A").px(18, 25, "F");
    c.px(13, 28, "A").px(18, 23, "g");
  }
  c.hline(7, 18, 14, "m");
  c.px(i ? 14 : 16, 11, "S").px(i ? 15 : 13, 9, "s");
  c.hline(2, 30, 24, "q");
});

export const buildingSprites: SpriteDef[] = [hq, catHouse, shipDepot, blastFurnace];
