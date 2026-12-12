import type { SpriteDef } from "../types";
import { METAL, ORE, STONE, make } from "./draw";

const ore = make("ore", 16, 16, 1, 0, (c) => {
  c.ellipse(6.5, 9.5, 4.5, 3.8, ORE);
  c.ellipse(11, 10.5, 3, 2.8, ORE);
  c.ellipse(8.5, 6.5, 3, 2.6, ORE);
  c.px(7, 5, "h").px(5, 8, "h").px(11, 9, "h");
  c.hline(4, 12, 9, "z");
});

const ingot = make("ingot", 16, 16, 1, 0, (c) => {
  // 台形のインゴット（幅 7）。上面が明るく、下が暗い。
  const bar = (x: number, y: number) => {
    c.hline(x + 1, y, 5, "Y");
    c.hline(x, y + 1, 7, "y").px(x, y + 1, "Y");
    c.hline(x, y + 2, 7, "y");
    c.hline(x, y + 3, 7, "z");
    c.px(x + 2, y, "h");
  };
  bar(0, 10);
  bar(8, 10);
  bar(4, 5);
  c.hline(3, 9, 9, "k");
});

const VEIN: [number, number][] = [
  [1, 13],
  [4, 11],
  [6, 8],
  [9, 8],
  [10, 5],
  [14, 3],
];

const feverVein = make(
  "fever-vein",
  16,
  16,
  2,
  3,
  (c, i) => {
    for (let k = 0; k < VEIN.length - 1; k++) {
      c.line(VEIN[k]![0], VEIN[k]![1], VEIN[k + 1]![0], VEIN[k + 1]![1], i === 0 ? "A" : "a");
    }
    c.outline(i === 0 ? "a" : "b").outline("b");
    if (i === 0) c.px(6, 8, "h");
  },
  false,
);

/** 掘削面の岩のかたまり（x, y, 幅, 高さ）。少しずつずらして積み、つなぎ目が並ばないようにする。 */
const FACE_ROCKS: ReadonlyArray<readonly [number, number, number, number]> = [
  [0, 0, 14, 9],
  [15, 0, 18, 7],
  [34, 0, 12, 10],
  [47, 0, 20, 8],
  [68, 0, 13, 9],
  [82, 0, 14, 7],
  [0, 10, 9, 10],
  [10, 10, 15, 12],
  [26, 8, 11, 10],
  [38, 11, 17, 9],
  [56, 9, 10, 12],
  [67, 10, 16, 10],
  [84, 8, 12, 12],
  [0, 21, 17, 9],
  [18, 23, 12, 11],
  [31, 19, 14, 9],
  [46, 21, 16, 10],
  [63, 22, 12, 9],
  [76, 21, 20, 10],
  [0, 31, 11, 9],
  [12, 35, 17, 8],
  [30, 29, 13, 11],
  [44, 32, 12, 8],
  [57, 32, 18, 10],
  [76, 32, 10, 9],
  [87, 32, 9, 11],
  [0, 41, 15, 7],
  [16, 44, 14, 4],
  [31, 41, 16, 7],
  [48, 41, 11, 7],
  [60, 43, 17, 5],
  [78, 42, 18, 6],
];

/** 鉱石の粒（中心 x, y, 大きさ）。岩のあいだに顔を出している。 */
const FACE_ORE: ReadonlyArray<readonly [number, number, number]> = [
  [22, 14, 2.6],
  [27, 17, 1.6],
  [61, 6, 2.2],
  [52, 26, 2.8],
  [57, 29, 1.6],
  [11, 33, 2.2],
  [83, 27, 2.4],
  [88, 24, 1.4],
  [40, 38, 1.8],
  [72, 40, 2],
];

/**
 * 掘削の最前線（クリックして掘る岩の壁）。96x48 を 2 倍＝192x96 で1枚だけ貼る（小さな絵を並べると
 * 同じ形が繰り返して何の絵か分からなくなるため。プレイヤーの声「現状謎の物体」）。
 * 積み重なった岩に鉱石の粒が顔を出していて、こまごとに粒がきらっと光る。つるはしは別の絵（dig-pick）。
 */
const digFace = make(
  "dig-face",
  96,
  48,
  2,
  2,
  (c, i) => {
    c.rect(0, 0, 96, 48, "k");
    FACE_ROCKS.forEach(([x, y, w, h], k) => {
      // 色を少しずつ変え、角を落として、れんがでなく岩に見せる
      c.bevel(x, y, w, h, k % 3 === 1 ? ["s", "q", "q"] : STONE);
      for (const [cx, cy] of [
        [x, y],
        [x + w - 1, y],
        [x, y + h - 1],
        [x + w - 1, y + h - 1],
      ] as const)
        c.px(cx, cy, "k");
      if (w > 10 && h > 7) c.px(x + 1, y + 1, "k").px(x + w - 2, y + h - 2, "k");
      // 岩の面のざらつき
      c.px(x + 2 + ((x * 7) % Math.max(1, w - 4)), y + 2 + ((y * 5) % Math.max(1, h - 4)), "s");
      if (w > 12) c.hline(x + 3, y + Math.floor(h / 2), Math.floor(w / 3), "s");
    });
    // 割れ目
    c.line(30, 2, 35, 12, "k").line(35, 12, 33, 20, "k");
    c.line(64, 14, 70, 25, "k").line(70, 25, 79, 28, "k");
    c.line(6, 24, 14, 29, "k");
    for (const [x, y, r] of FACE_ORE) {
      c.disc(x, y, r + 0.8, ["k", "k", "k"]);
      c.disc(x, y, r, ORE);
    }
    // きらめき（こまごとに別の粒が光る）
    const sparks =
      i === 0 ? FACE_ORE.filter((_, k) => k % 2 === 0) : FACE_ORE.filter((_, k) => k % 2);
    for (const [x, y, r] of sparks) c.px(Math.round(x - r / 2), Math.round(y - r / 2), "h");
  },
  false,
);

/**
 * 掘削面の上のつるはし（40x40）。こま 0 は振り上げ、1 は振り下ろす途中、2 は岩に当たったところ。
 * 握りは左下、刃先は右下（当たるこまで右下の角に届く）。
 */
const PICK_GRIP = [11, 36] as const;
const PICK_ANGLES = [100, 68, 32];
const digPick = make(
  "dig-pick",
  40,
  40,
  3,
  0,
  (c, i) => {
    const a = (PICK_ANGLES[i]! * Math.PI) / 180;
    const [gx, gy] = PICK_GRIP;
    const ux = Math.cos(a);
    const uy = -Math.sin(a);
    const hx = gx + ux * 22;
    const hy = gy + uy * 22;
    // 柄（2マスの太さ）
    c.line(gx, gy, Math.round(hx), Math.round(hy), "W");
    c.line(gx + 1, gy, Math.round(hx + 1), Math.round(hy), "w");
    c.line(gx, gy, Math.round(gx + ux * 4), Math.round(gy + uy * 4), "v");
    // 頭：柄に直角に、両端が少し握りのほうへ反る
    const px = -uy;
    const py = ux;
    for (const side of [1, -1]) {
      for (let k = 0; k <= 11; k++) {
        const bend = (k * k) / 40;
        const x = hx + side * px * k - ux * bend;
        const y = hy + side * py * k - uy * bend;
        c.px(Math.round(x), Math.round(y), k > 8 ? "M" : "m");
        c.px(Math.round(x - ux), Math.round(y - uy), k > 9 ? "m" : "n");
        if (k < 7) c.px(Math.round(x + ux), Math.round(y + uy), "M");
      }
    }
    c.disc(hx, hy, 1.8, METAL);
    c.outline();
  },
  false,
);

const warn = make("warn", 16, 16, 1, 0, (c) => {
  for (let y = 1; y <= 14; y++) {
    const hw = 0.5 + (y - 1) * 0.5;
    const x0 = Math.ceil(7.5 - hw);
    const x1 = Math.floor(7.5 + hw);
    for (let x = x0; x <= x1; x++) c.px(x, y, x === x0 ? "A" : x === x1 ? "b" : "a");
  }
  c.hline(1, 14, 14, "b");
  c.rect(7, 5, 2, 5, "e").rect(7, 11, 2, 2, "e");
});

export const itemSprites: SpriteDef[] = [ore, ingot, feverVein, digFace, digPick, warn];
