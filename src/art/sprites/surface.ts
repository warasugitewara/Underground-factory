// 地上の飾りの動き：やぐらの巻き上げ車輪・煙・旗・作業員・工房（I6）の建物。
// どれもゲームの数字には関わらない。動かし方は render/scene-surface.ts。
import type { SpriteDef } from "../types";
import { AMBER, BRICK, METAL, STONE, TEAL, WOOD, make, type Canvas } from "./draw";

/** やぐらの巻き上げ車輪。4こまで 90° 回る（スポーク 4 本なので 90° で元の絵に戻る）。 */
const wheel = make("headframe-wheel", 16, 16, 4, 0, (c, i) => {
  const cx = 7.5;
  const cy = 7.5;
  c.disc(cx, cy, 7, METAL);
  c.disc(cx, cy, 5.2, ["n", "n", "n"]);
  const a0 = (i * Math.PI) / 8;
  for (let k = 0; k < 4; k++) {
    const a = a0 + (k * Math.PI) / 2;
    c.line(
      Math.round(cx + Math.cos(a) * 1.5),
      Math.round(cy + Math.sin(a) * 1.5),
      Math.round(cx + Math.cos(a) * 5),
      Math.round(cy + Math.sin(a) * 5),
      "M",
    );
  }
  c.disc(cx, cy, 1.6, ["M", "m", "n"]);
  c.px(7, 7, "k").px(8, 8, "k");
});

/** 煙のひとかたまり（縁取りなし。動かす側で大きさと薄さを変える）。 */
const smoke = make(
  "smoke",
  8,
  8,
  1,
  0,
  (c) => {
    c.disc(3.5, 3.5, 3.4, ["h", "S", "s"]);
  },
  false,
);

/** やぐらの上の旗。3こまではためく（竿は描く側の線）。 */
const flag = make("flag", 12, 9, 3, 4, (c, i) => {
  for (let x = 0; x < 11; x++) {
    const yo = Math.round(Math.sin(x * 0.7 - i * 2.1) * (x / 10));
    c.vline(x, 1 + yo, 6, x % 4 === 3 ? "r" : "R");
    c.px(x, 6 + yo, "r");
  }
  // つるはし印
  const y0 = 2 + Math.round(Math.sin(3 * 0.7 - i * 2.1) * 0.3);
  c.px(3, y0, "A")
    .px(4, y0 + 1, "A")
    .px(5, y0 + 2, "A")
    .px(5, y0, "A")
    .px(3, y0 + 2, "A");
});

/**
 * 作業員（右向き）。0・1：手ぶらで歩く、2・3：鉱石の袋を背負って歩く。
 * ヘルメットの前に灯り。向きは描く側で左右を返す。
 */
const worker = make("worker", 12, 16, 4, 0, (c, i) => {
  const step = i % 2;
  const carry = i >= 2;
  // 足
  if (step === 0) {
    c.line(5, 11, 3, 14, "n").line(6, 11, 8, 14, "n");
    c.px(3, 15, "v").px(8, 15, "v").px(2, 15, "v").px(9, 15, "v");
  } else {
    c.vline(5, 11, 4, "n").vline(6, 11, 4, "u");
    c.hline(5, 15, 3, "v");
  }
  // 体（つなぎ）と腕
  c.bevel(3, 6, 6, 6, TEAL);
  c.hline(3, 9, 6, "u");
  if (carry) c.px(3, 7, "C").px(2, 7, "C");
  else c.px(8, 8 + step, "C").px(9, 8 + step, "C");
  // 顔とヘルメット（灯り付き）
  c.rect(4, 4, 4, 2, "C");
  c.px(7, 4, "e");
  c.hline(4, 5, 1, "c");
  c.bevel(3, 1, 6, 3, AMBER);
  c.hline(2, 3, 8, "a");
  c.px(9, 2, "h").px(10, 2, "A");
  // 背負った袋（鉱石がのぞく）
  if (carry) {
    c.bevel(0, 4, 4, 6, WOOD);
    c.px(1, 4, "Y").px(2, 3, "y").px(1, 3, "Y");
  }
});

/** 工房（I6）の 3 段階。2こまで炉の火がゆらぐ。煙突の先は WORKSHOP_CHIMNEY。 */
function forge(c: Canvas, x: number, y: number, w: number, h: number, i: number): void {
  c.rect(x, y, w, h, "k");
  c.rect(x + 1, y + 1, w - 2, h - 1, i ? "f" : "g");
  c.hline(x + 1, y + h - 2, w - 2, i ? "F" : "f");
  c.px(x + 1 + (i ? 1 : 0), y + h - 3, "F");
}

function ingots(c: Canvas, x: number, y: number, rows: number): void {
  for (let r = 0; r < rows; r++) {
    const n = rows - r;
    for (let k = 0; k < n; k++) {
      const bx = x + r * 2 + k * 4;
      const by = y - r * 2;
      c.bevel(bx, by, 4, 2, AMBER);
    }
  }
}

function anvil(c: Canvas, x: number, y: number): void {
  c.hline(x, y, 6, "M");
  c.hline(x + 1, y + 1, 4, "m");
  c.rect(x + 2, y + 2, 2, 2, "n");
  c.hline(x + 1, y + 4, 4, "n");
}

// 幅 24 で描く（猫小屋と出荷の機械の列のあいだに収まるように）
const workshop1 = make("workshop-1", 24, 32, 2, 3, (c, i) => {
  // 小屋：木の壁、片流れの屋根、細い煙突
  c.bevel(15, 7, 3, 8, METAL);
  for (let r = 0; r < 5; r++) c.hline(2, 12 + r, 20, r === 0 ? "W" : r === 4 ? "v" : "w");
  c.bevel(3, 17, 18, 13, WOOD);
  for (let x = 7; x < 21; x += 4) c.vline(x, 18, 11, "v");
  // 開いた戸口に炉と金床
  c.rect(5, 20, 10, 10, "k");
  forge(c, 6, 21, 4, 6, i);
  anvil(c, 10, 25);
  // 外に延べ棒
  ingots(c, 16, 28, 2);
  c.hline(1, 30, 22, "q");
});

const workshop2 = make("workshop-2", 24, 32, 2, 3, (c, i) => {
  // 石の工房：赤い瓦、れんがの煙突、延べ棒の看板
  c.bevel(16, 2, 5, 11, BRICK);
  c.hline(15, 2, 7, "D");
  for (let r = 0; r < 6; r++) {
    const x0 = 1 + Math.max(0, 5 - r);
    c.hline(x0, 8 + r, 23 - x0, r === 5 ? "r" : r % 2 ? "R" : "B");
  }
  c.bevel(1, 14, 22, 16, STONE);
  for (let y = 17; y < 30; y += 4) c.hline(2, y, 20, "q");
  c.bevel(3, 15, 7, 4, AMBER);
  c.rect(5, 16, 3, 2, "b");
  // 大きな戸口：炉と金床
  c.rect(11, 18, 11, 12, "k");
  forge(c, 12, 19, 5, 8, i);
  anvil(c, 16, 24);
  // 窓に火の色
  c.rect(3, 22, 4, 4, "k");
  c.rect(4, 23, 2, 2, i ? "F" : "a");
  ingots(c, 2, 28, 1);
  c.hline(0, 30, 24, "q");
});

const workshop3 = make("workshop-3", 24, 32, 2, 3, (c, i) => {
  // 大きなれんがの工房：金の縁の屋根、煙突 2 本、歯車の看板、炉が 2 つ
  c.bevel(17, 1, 5, 11, BRICK);
  c.hline(16, 1, 7, "D");
  c.bevel(3, 4, 4, 7, BRICK);
  c.hline(2, 4, 6, "D");
  for (let r = 0; r < 5; r++) {
    const inset = Math.max(0, 3 - r);
    c.hline(1 + inset, 8 + r, 22 - 2 * inset, r === 0 ? "A" : r === 4 ? "b" : "a");
  }
  c.bevel(1, 13, 22, 17, BRICK);
  for (let y = 16; y < 30; y += 3) c.hline(2, y, 20, "D");
  // 歯車の看板
  c.disc(12, 16.5, 3.2, AMBER);
  c.disc(12, 16.5, 1.2, ["b", "b", "b"]);
  for (const [dx, dy] of [
    [0, -4],
    [0, 4],
    [-4, 0],
    [4, 0],
  ] as const)
    c.px(12 + dx, 16 + dy, "a");
  // 炉の戸口 2 つ、金床と延べ棒の山
  c.rect(2, 21, 8, 9, "k");
  forge(c, 3, 22, 6, 7, i);
  c.rect(14, 21, 8, 9, "k");
  forge(c, 15, 22, 6, 7, 1 - i);
  anvil(c, 9, 25);
  ingots(c, 15, 28, 2);
  c.hline(0, 30, 24, "q");
});

/** 太陽（昼夜、core/daytime.ts）。ドットの円と、4 方向の短い光。縁取りなし。 */
const sun = make(
  "sun",
  16,
  16,
  1,
  0,
  (c) => {
    c.disc(7.5, 7.5, 4.6, ["A", "A", "a"]);
    c.px(6, 5, "h").px(5, 6, "h");
    for (const [x, y] of [
      [7, 0],
      [8, 0],
      [7, 15],
      [8, 15],
      [0, 7],
      [0, 8],
      [15, 7],
      [15, 8],
      [2, 2],
      [13, 2],
      [2, 13],
      [13, 13],
    ] as const)
      c.px(x, y, "A");
  },
  false,
);

/** 月（昼夜）。欠けた月：明るい円から、右上にずらした円の分を抜く。縁取りなし。 */
const moon = make(
  "moon",
  12,
  12,
  1,
  0,
  (c) => {
    c.disc(5.5, 5.5, 4.6, ["h", "h", "S"]);
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 12; x++) {
        if ((x - 7.6) ** 2 + (y - 3.8) ** 2 < 3.9 ** 2) c.px(x, y, ".");
      }
    c.px(3, 6, "S").px(4, 8, "S");
  },
  false,
);

export const surfaceSprites: SpriteDef[] = [
  sun,
  moon,
  wheel,
  smoke,
  flag,
  worker,
  workshop1,
  workshop2,
  workshop3,
];
