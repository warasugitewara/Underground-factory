// 工場都市（Ruling AW）の5つの建物。地上の本社の列の後ろに、縦穴の右から左→右へ並ぶ（位置は render/world.ts の
// CITY_SPOTS）。下のほうは本社・出荷所・出荷の機械に隠れるので、上の 2/3 で見分けがつくように描く。
// 2こまで窓の明かりがまたたく。どれも幅 40。
import type { SpriteDef } from "../types";
import { AMBER, BRICK, METAL, STONE, TEAL, WOOD, make, type Canvas } from "./draw";

/** 窓の列：x0 から 4px おきに n 個、明かりは i と位置でずらす。 */
function windows(c: Canvas, x0: number, y: number, n: number, i: number, seed: number): void {
  for (let k = 0; k < n; k++) {
    const lit = (k * 7 + seed + i) % 3 !== 0;
    c.rect(x0 + k * 4, y, 2, 2, lit ? "A" : "n");
  }
}

/** 社員寮：3階建ての木とれんがの寮。干した洗濯物と、屋根の上の小さな給水タンク。 */
const dorm = make("city-1", 40, 44, 2, 2, (c, i) => {
  c.bevel(28, 2, 6, 6, WOOD);
  c.vline(29, 8, 4, "v").vline(32, 8, 4, "v");
  for (let r = 0; r < 4; r++) c.hline(3 + r, 11 + r, 34 - 2 * r, r === 0 ? "B" : "D");
  c.bevel(3, 15, 34, 28, BRICK);
  for (let fl = 0; fl < 3; fl++) {
    c.hline(4, 23 + fl * 7, 32, "D");
    windows(c, 6, 18 + fl * 7, 8, i, fl);
  }
  // 洗濯物のひも
  c.hline(5, 37, 12, "h");
  c.px(7, 38, "L").px(10, 38, "R").px(13, 38, "h");
  c.rect(26, 36, 6, 7, "k");
  c.rect(27, 37, 4, 6, "w");
});

/** 市場通り：屋台のしま模様の日よけと、高い看板の柱。 */
const market = make("city-2", 40, 46, 2, 2, (c, i) => {
  // 看板の柱（上のほうで見えるように高く）
  c.vline(19, 2, 18, "n");
  c.bevel(12, 2, 16, 8, AMBER);
  c.rect(15, 4, 10, 4, "b");
  c.px(16 + (i ? 4 : 0), 5, "A").px(18 + (i ? 4 : 0), 5, "A");
  // 2階建ての店の並び
  c.bevel(2, 18, 36, 27, STONE);
  for (let k = 0; k < 3; k++) {
    const x = 3 + k * 12;
    // しまの日よけ
    for (let s = 0; s < 10; s++) c.vline(x + s, 26, 3, s % 2 ? "h" : k === 1 ? "t" : "R");
    c.hline(x, 29, 10, "k");
    windows(c, x + 1, 21, 3, i, k);
    c.rect(x + 2, 31, 6, 13, "k");
    c.rect(x + 3, 32, 4, 4, k === 0 ? "Y" : k === 1 ? "C" : "y");
  }
});

/** 鉄道駅：時計台のある駅舎と、手前に出るホームの屋根。 */
const station = make("city-3", 40, 50, 2, 1, (c, i) => {
  // 時計台
  c.bevel(15, 4, 10, 18, STONE);
  for (let r = 0; r < 3; r++) c.hline(14 + r, 2 - r + 2, 12 - 2 * r, "D");
  c.disc(19.5, 10.5, 3.6, ["h", "h", "s"]);
  c.vline(19, 8, 3, "k");
  c.line(19, 10, i ? 22 : 21, i ? 10 : 12, "k");
  // 駅舎
  for (let r = 0; r < 4; r++) c.hline(1 + r, 20 + r, 38 - 2 * r, r % 2 ? "B" : "D");
  c.bevel(2, 24, 36, 25, BRICK);
  windows(c, 5, 28, 8, i, 2);
  c.rect(16, 34, 8, 15, "k");
  c.rect(17, 35, 6, 14, "W");
  c.rect(17, 41, 6, 1, "v");
  // ホームの屋根
  c.hline(0, 33, 14, "M");
  c.hline(26, 33, 14, "M");
  c.vline(2, 34, 15, "n").vline(37, 34, 15, "n");
});

/** 発電所街：太い冷却塔と、青く光る変電所。 */
const powerTown = make("city-4", 40, 54, 2, 2, (c, i) => {
  // 冷却塔（すぼまった形）
  for (let y = 0; y < 34; y++) {
    const half = Math.round(9 - 4 * Math.sin((y / 33) * Math.PI));
    c.hline(22 - half, 4 + y, half * 2, y % 6 === 0 ? "s" : "S");
    c.px(22 - half, 4 + y, "q").px(21 + half, 4 + y, "q");
  }
  c.hline(13, 4, 18, "q");
  // 変電所の建物と光る線
  c.bevel(1, 30, 18, 23, METAL);
  c.bevel(3, 33, 14, 6, TEAL);
  c.hline(4, 35, 12, i ? "T" : "t");
  windows(c, 4, 44, 4, i, 1);
  // 電線の柱
  c.vline(36, 22, 31, "v");
  c.hline(33, 24, 7, "v");
  c.px(33, 25, i ? "T" : "u").px(39, 25, i ? "u" : "T");
  c.bevel(20, 38, 14, 15, STONE);
});

/** 中央タワー：いちばん高い塔。てっぺんの灯りが点滅する。工場都市の完成のしるし。 */
const tower = make("city-5", 40, 80, 2, 1, (c, i) => {
  // アンテナと灯り
  c.vline(19, 1, 9, "M");
  c.px(19, 0, i ? "R" : "r").px(20, 0, i ? "R" : "r");
  // 金の冠
  for (let r = 0; r < 4; r++) c.hline(16 - r, 10 + r, 8 + 2 * r, r === 0 ? "A" : "a");
  // 塔の本体（上に行くほど細い）
  const halfAt = (y: number) => Math.round(6 + ((y - 14) / 65) * 9);
  for (let y = 14; y < 79; y++) {
    const half = halfAt(y);
    c.hline(20 - half, y, half * 2, "m");
    c.px(20 - half, y, "M").px(19 + half, y, "n");
  }
  for (let y = 18; y < 74; y += 5) {
    const half = halfAt(y);
    for (let x = 22 - half; x < 18 + half; x += 3) c.rect(x, y, 2, 2, (x + y + i) % 4 ? "A" : "L");
  }
  c.rect(15, 70, 10, 9, "k");
  c.rect(16, 71, 8, 8, "a");
});

export const citySprites: SpriteDef[] = [dorm, market, station, powerTown, tower];
