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

function sleep(c: Canvas, i: number): void {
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
}

function eat(c: Canvas, i: number): void {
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
}

/**
 * なでられた猫（地図の猫を押したとき）：座って目を細め、しっぽを立てて振る。2 こまで頭が少し弾む。
 */
function pet(c: Canvas, i: number): void {
  // しっぽ：立てて先を振る（体の左に出す）
  const tail: [number, number][] = i
    ? [
        [3, 12],
        [2, 11],
        [1, 10],
        [1, 9],
        [1, 8],
        [2, 7],
      ]
    : [
        [3, 12],
        [2, 11],
        [2, 10],
        [2, 9],
        [1, 8],
        [1, 7],
      ];
  for (const [x, y] of tail) c.px(x, y, "c");
  c.px(tail[5]![0], tail[5]![1], "d");
  // 座った体（後ろ足をたたみ、前足をそろえる）
  c.ellipse(6.5, 10.5, 3.2, 3, FUR);
  c.rect(8, 8, 3, 4, "C").vline(10, 8, 4, "c");
  c.vline(9, 11, 3, "c").vline(11, 11, 3, "c");
  c.px(9, 13, "d").px(11, 13, "d");
  c.px(4, 8, "d").px(6, 8, "d");
  // 頭：目を細めて笑う（^ ^）、ほおを赤く
  const y = 3 + i;
  c.bevel(8, y, 6, 5, FUR);
  c.px(8, y - 1, "c")
    .px(9, y - 1, "d")
    .px(12, y - 1, "d")
    .px(13, y - 1, "c");
  c.px(9, y + 2, "e")
    .px(10, y + 1, "e")
    .px(12, y + 1, "e")
    .px(13, y + 2, "e");
  c.px(9, y + 3, "p").px(13, y + 3, "p");
  c.px(11, y + 3, "e");
}

/**
 * しつこくなですぎたときの威嚇：背中を丸めて毛を逆立て、しっぽを太く立て、口を開けて牙を見せる。
 * 2 こまで背中の毛としっぽの先がざわざわする。
 */
function hiss(c: Canvas, i: number): void {
  // 太く立てたしっぽ（2 px 幅、先がこまごとに揺れる）
  c.rect(1, 3, 2, 6, "c").vline(1, 3, 6, "C");
  c.px(1 + i, 2, "c").px(2 - i, 1, "d");
  // 突っ張った 4 本足（長く伸ばす）
  for (const x of [3, 5, 10, 12]) {
    c.vline(x, 8, 6, "c");
    c.px(x, 13, "d");
  }
  // 山なりに丸めた背中（真ん中が高い）
  c.ellipse(7.5, 6.5, 5, 2.6, FUR);
  c.hline(5, 3, 5, "c");
  // 逆立った背中の毛（こまごとに互い違い）
  for (let k = 0; k < 3; k++) c.px(5 + k * 2 + i, 2, "d");
  c.px(4, 4, "d").px(6, 4, "d").px(8, 4, "d").px(10, 4, "d");
  // 低く構えた頭：耳を伏せ、目をつり上げ、口を開けて牙
  c.bevel(10, 7, 6, 5, FUR);
  c.px(10, 7, "d").px(15, 7, "d");
  c.px(11, 8, "e").px(12, 9, "e").px(14, 8, "e").px(13, 9, "e");
  c.rect(12, 10, 3, 2, "r").px(12, 10, "h").px(14, 10, "h");
}

/** なでたときに猫の上に浮かぶハート（8x8）。 */
const catHeart = make("cat-heart", 8, 8, 1, 0, (c) => {
  const rows = [".RR.RR..", "RRRRRRR.", "RRRRRRR.", ".RRRRR..", "..RRR...", "...R...."];
  rows.forEach((r, y) => r.split("").forEach((ch, x) => ch !== "." && c.px(x, y + 1, ch)));
  c.px(1, 2, "p").px(2, 2, "p");
  c.px(5, 3, "r").px(4, 4, "r").px(3, 5, "r");
});

/** 威嚇のときに頭の上に出る怒りマーク（8x8）。 */
const catAngry = make("cat-angry", 8, 8, 1, 0, (c) => {
  const rows = [".R...R..", "RR...RR.", "........", "........", "RR...RR.", ".R...R.."];
  rows.forEach((r, y) => r.split("").forEach((ch, x) => ch !== "." && c.px(x, y + 1, ch)));
});

/** 猫の姿勢：歩く・眠る・食べる・なでられる・威嚇（スプライトは cat-<姿勢>）。 */
export type CatPose = "walk" | "sleep" | "eat" | "pet" | "hiss";
/** 姿勢ごとの描き方・こま数・こまの速さ・頭の左下（首輪を巻く所。こま i ごと）。 */
export const CAT_POSES: Record<
  CatPose,
  {
    draw: (c: Canvas, i: number) => void;
    n: number;
    fps: number;
    neck: (i: number) => [number, number];
  }
> = {
  walk: { draw: walk, n: 4, fps: 8, neck: (i) => [9, 7 + (i % 2)] },
  sleep: { draw: sleep, n: 2, fps: 1.5, neck: (i) => [9, 12 + i] },
  eat: { draw: eat, n: 2, fps: 3, neck: (i) => [8, 11 + i] },
  pet: { draw: pet, n: 2, fps: 6, neck: (i) => [8, 7 + i] },
  hiss: { draw: hiss, n: 2, fps: 8, neck: () => [10, 11] },
};

export const catSprites: SpriteDef[] = [
  ...(Object.keys(CAT_POSES) as CatPose[]).map((pose) => {
    const p = CAT_POSES[pose];
    return make(`cat-${pose}`, 16, 16, p.n, p.fps, p.draw);
  }),
  catHeart,
  catAngry,
];
