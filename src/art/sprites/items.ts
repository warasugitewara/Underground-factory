import type { SpriteDef } from "../types";
import { ORE, STONE, make } from "./draw";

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

const digFace = make(
  "dig-face",
  16,
  16,
  1,
  0,
  (c) => {
    c.rect(0, 0, 16, 16, "q");
    c.bevel(0, 0, 7, 6, STONE).bevel(8, 1, 8, 5, STONE).bevel(2, 7, 6, 5, STONE);
    c.bevel(9, 7, 7, 6, STONE).bevel(0, 13, 8, 3, STONE).bevel(9, 14, 7, 2, STONE);
    c.hline(1, 3, 3, "s").hline(10, 9, 2, "s");
    c.line(7, 0, 8, 6, "k").line(7, 6, 1, 7, "k").line(8, 13, 9, 7, "k");
    c.line(5, 12, 6, 16, "k").line(8, 6, 16, 7, "k");
    // つるはし
    c.line(5, 15, 11, 7, "w").line(5, 14, 11, 6, "W");
    c.line(8, 5, 14, 8, "M").px(8, 5, "m").px(14, 8, "m").px(9, 6, "k");
    c.px(12, 3, "y").px(3, 9, "y");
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

export const itemSprites: SpriteDef[] = [ore, ingot, feverVein, digFace, warn];
