import type { SpriteDef } from "../types";
import { FUR, make, type Canvas } from "./draw";

function head(c: Canvas, x: number, y: number): void {
  c.bevel(x, y, 6, 5, FUR);
  c.px(x, y - 1, "c")
    .px(x + 1, y - 1, "d")
    .px(x + 4, y - 1, "d")
    .px(x + 5, y - 1, "c");
  c.px(x + 2, y + 2, "e")
    .px(x + 4, y + 2, "e")
    .px(x + 3, y + 3, "p");
}

function walk(c: Canvas, i: number): void {
  // しっぽ（ゆらゆら）
  const tail: [number, number][] =
    i % 2 === 0
      ? [
          [2, 8],
          [1, 7],
          [1, 6],
          [1, 5],
          [2, 4],
        ]
      : [
          [2, 8],
          [1, 8],
          [1, 7],
          [1, 6],
          [1, 5],
        ];
  for (const [x, y] of tail) c.px(x, y, "c");
  c.px(tail[4]![0], tail[4]![1], "d");
  // 足：対角でふたつずつ上がる
  const legsX = [3, 5, 9, 11];
  const lifted = [[1, 2], [], [0, 3], []][i];
  legsX.forEach((x, k) => {
    const up = lifted!.includes(k);
    c.vline(x, 11, up ? 1 : 3, "c");
    c.px(x, up ? 11 : 13, "d");
    if (up) c.px(x + 1, 12, "d");
  });
  c.ellipse(7, 8, 5, 3, FUR);
  c.px(4, 6, "d").px(6, 6, "d").px(8, 6, "d");
  head(c, 9, 3 + (i % 2));
}

const catWalk = make("cat-walk", 16, 16, 4, 8, walk);

const catSleep = make("cat-sleep", 16, 16, 2, 1.5, (c, i) => {
  c.ellipse(7.5, 11 - i * 0.5, 6, 3.2 + i * 0.4, FUR);
  c.hline(2, 13, 9, "d");
  c.bevel(9, 8 + i, 5, 5, FUR);
  c.px(9, 7 + i, "c")
    .px(10, 7 + i, "d")
    .px(12, 7 + i, "d")
    .px(13, 7 + i, "c");
  c.hline(10, 10 + i, 2, "e").hline(12, 10 + i, 2, "e");
  c.px(12, 11 + i, "p");
  c.px(2, 12, "c").px(1, 11, "d");
  for (let k = 0; k < 3; k++) c.px(4 + k * 2, 9 - i, "d");
  const o = i === 0 ? 0 : -2;
  const z: [number, number][] = [
    [10, 1],
    [11, 1],
    [12, 1],
    [11, 2],
    [10, 3],
    [11, 3],
    [12, 3],
  ];
  for (const [x, y] of z) c.px(x + i, y + o + 1, "h");
});

const catEat = make("cat-eat", 16, 16, 2, 3, (c, i) => {
  c.vline(2, 12, 2, "c").vline(4, 12, 2, "c").vline(7, 12, 2, "c");
  c.px(2, 13, "d").px(4, 13, "d").px(7, 13, "d");
  c.ellipse(5, 8.5, 4.5, 3, FUR);
  c.px(3, 6, "d").px(5, 6, "d").px(7, 6, "d");
  const tail: [number, number][] = i
    ? [
        [1, 8],
        [0, 7],
        [0, 6],
        [1, 5],
      ]
    : [
        [1, 8],
        [1, 7],
        [1, 6],
        [1, 5],
      ];
  for (const [x, y] of tail) c.px(x, y, "c");
  c.bevel(9, 12, 6, 2, ["R", "r", "D"]);
  c.px(10, 11, "a").px(12, 11, "b");
  c.bevel(8, 7 + i, 6, 5, FUR);
  c.px(8, 6 + i, "c")
    .px(9, 6 + i, "d")
    .px(12, 6 + i, "d")
    .px(13, 6 + i, "c");
  c.px(10, 9 + i, "e")
    .px(12, 9 + i, "e")
    .px(11, 10 + i, "p");
});

export const catSprites: SpriteDef[] = [catWalk, catSleep, catEat];
