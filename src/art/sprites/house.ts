// 家の中（猫小屋の中）：部屋の背景と家具。家具の名前は furniture-<id>（content/house.ts の id）。
// 壁の家具は 16x16、床の家具は 24x24（下が床にそろう）。どれもゲームの数字には関わらない絵。
import type { SpriteDef } from "../types";
import { AMBER, BRICK, METAL, WOOD, make, type Canvas } from "./draw";

/** 部屋の大きさ（絵の px）。壁の下端（床の上端）は ROOM_FLOOR_Y。 */
export const ROOM_W = 192;
export const ROOM_H = 112;
export const ROOM_FLOOR_Y = 70;

const room = make(
  "house-room",
  ROOM_W,
  ROOM_H,
  1,
  0,
  (c) => {
    // 壁：縦の板張り、上に梁
    for (let x = 0; x < ROOM_W; x++) {
      const k = x % 12;
      c.vline(x, 6, ROOM_FLOOR_Y - 6, k === 0 ? "v" : k === 1 ? "W" : "w");
    }
    c.rect(0, 0, ROOM_W, 6, "v");
    c.hline(0, 5, ROOM_W, "b");
    for (let x = 6; x < ROOM_W; x += 30) c.rect(x, 1, 3, 4, "w");
    // 腰板（壁の下のほう）
    c.rect(0, ROOM_FLOOR_Y - 14, ROOM_W, 14, "v");
    c.hline(0, ROOM_FLOOR_Y - 14, ROOM_W, "W");
    for (let x = 4; x < ROOM_W; x += 16) c.rect(x, ROOM_FLOOR_Y - 11, 12, 8, "w");
    // 床：横の板（奥ほど暗い）
    for (let y = ROOM_FLOOR_Y; y < ROOM_H; y++) {
      const row = y - ROOM_FLOOR_Y;
      const ch = row < 2 ? "q" : row % 7 === 0 ? "v" : row < 14 ? "w" : "W";
      c.hline(0, y, ROOM_W, ch);
    }
    for (let y = ROOM_FLOOR_Y + 7; y < ROOM_H; y += 7) {
      const off = ((y / 7) % 2) * 23;
      for (let x = off; x < ROOM_W; x += 46) c.vline(x, y - 6, 6, "v");
    }
    // 小さな窓（右上：外の地上の空と星）
    c.rect(ROOM_W - 30, 10, 22, 16, "v");
    c.rect(ROOM_W - 28, 12, 18, 12, "l");
    c.px(ROOM_W - 25, 14, "h")
      .px(ROOM_W - 15, 17, "h")
      .px(ROOM_W - 20, 20, "A");
    c.vline(ROOM_W - 19, 12, 12, "v").hline(ROOM_W - 28, 17, 18, "v");
  },
  false,
);

const wall = (id: string, n: number, fps: number, fn: (c: Canvas, i: number) => void) =>
  make(`furniture-${id}`, 16, 16, n, fps, fn);
const floor = (id: string, n: number, fps: number, fn: (c: Canvas, i: number) => void) =>
  make(`furniture-${id}`, 24, 24, n, fps, fn);

// ---- 床 ----
const cushion = floor("cushion", 1, 0, (c) => {
  c.ellipse(11.5, 19, 10, 3.6, ["R", "R", "r"]);
  c.hline(5, 18, 14, "R").px(8, 17, "p").px(15, 17, "p");
  c.px(11, 19, "r").px(12, 19, "r");
  // 房飾り
  c.px(1, 20, "A").px(22, 20, "A");
});

const desk = floor("desk", 1, 0, (c) => {
  c.bevel(1, 9, 22, 4, WOOD);
  c.vline(3, 13, 10, "w").vline(20, 13, 10, "w");
  c.vline(4, 13, 10, "v").vline(21, 13, 10, "v");
  c.hline(3, 18, 18, "v");
  // 机の上：つるはしと灯り
  c.line(5, 4, 11, 8, "v");
  c.line(4, 3, 7, 6, "M").px(3, 3, "M").px(8, 4, "m");
  c.bevel(15, 4, 4, 5, AMBER);
  c.px(16, 3, "n").px(17, 3, "n");
});

const stove = floor("stove", 2, 3, (c, i) => {
  // 煙突
  c.vline(11, 0, 8, "n").vline(12, 0, 8, "m");
  c.ellipse(11.5, 14, 7, 7, ["m", "n", "k"]);
  c.hline(5, 9, 14, "n");
  // 火の窓
  c.rect(9, 13, 6, 4, "k");
  c.rect(10, 14, 4, 2, i ? "F" : "f");
  c.px(10 + i, 14, "A");
  c.vline(6, 20, 3, "n").vline(17, 20, 3, "n");
  c.hline(4, 23, 16, "q");
});

const tower = floor("tower", 1, 0, (c) => {
  // 柱（麻ひも）と台が3段
  c.vline(10, 2, 21, "b").vline(11, 2, 21, "a").vline(12, 2, 21, "b");
  c.bevel(3, 3, 12, 3, BRICK);
  c.bevel(9, 10, 13, 3, BRICK);
  c.bevel(2, 16, 12, 3, BRICK);
  c.bevel(1, 21, 22, 3, ["D", "B", "D"]);
  // ねずみのおもちゃ
  c.px(19, 13, "s").px(20, 13, "s").px(21, 14, "p");
});

const safe = floor("safe", 1, 0, (c) => {
  c.bevel(3, 5, 18, 17, METAL);
  c.rect(5, 7, 14, 13, "m");
  c.disc(11.5, 12.5, 3, ["M", "n", "k"]);
  c.px(11, 10, "A");
  c.vline(17, 10, 5, "n");
  // 上に金の延べ棒
  c.bevel(5, 2, 6, 3, AMBER);
  c.bevel(12, 2, 6, 3, AMBER);
  c.hline(3, 22, 18, "k").px(4, 23, "n").px(19, 23, "n");
});

const sofa = floor("sofa", 1, 0, (c) => {
  c.bevel(2, 6, 20, 9, ["t", "u", "u"]);
  c.bevel(1, 12, 22, 8, ["T", "t", "u"]);
  c.bevel(0, 10, 4, 10, ["t", "u", "u"]);
  c.bevel(20, 10, 4, 10, ["t", "u", "u"]);
  c.vline(12, 13, 6, "u");
  c.px(2, 21, "v").px(21, 21, "v").px(2, 22, "v").px(21, 22, "v");
});

// ---- 壁 ----
const clock = wall("clock", 2, 1, (c, i) => {
  c.bevel(4, 0, 8, 16, WOOD);
  c.disc(7.5, 4.5, 3, ["h", "h", "S"]);
  c.px(7, 3, "k").px(7, 4, "k").px(8, 4, "k");
  // 振り子
  c.rect(5, 9, 6, 6, "v");
  const x = i ? 9 : 6;
  c.vline(x, 9, 4, "a").px(x, 13, "A");
});

const specimens = wall("specimens", 1, 0, (c) => {
  c.bevel(0, 2, 16, 12, WOOD);
  c.rect(1, 3, 14, 10, "v");
  c.hline(1, 8, 14, "w");
  c.disc(3.5, 5.5, 1.6, ["T", "t", "u"]);
  c.disc(8, 5.5, 1.6, ["Y", "y", "z"]);
  c.disc(12.5, 5.5, 1.6, ["X", "X", "x"]);
  c.disc(5.5, 10.5, 1.6, ["A", "a", "b"]);
  c.disc(10.5, 10.5, 1.6, ["L", "L", "l"]);
});

const map = wall("map", 1, 0, (c) => {
  c.bevel(0, 1, 16, 14, WOOD);
  c.rect(1, 2, 14, 12, "h");
  c.rect(2, 3, 12, 10, "S");
  // 道と印
  for (const [x, y] of [
    [3, 11],
    [5, 10],
    [6, 8],
    [8, 7],
    [10, 6],
  ] as const)
    c.px(x, y, "q");
  c.px(11, 4, "R").px(13, 4, "R").px(12, 5, "R").px(11, 6, "R").px(13, 6, "R");
  c.hline(3, 4, 4, "s");
});

const model = wall("model", 1, 0, (c) => {
  // 棚板とトロッコ
  c.bevel(0, 12, 16, 3, WOOD);
  c.px(2, 15, "v").px(13, 15, "v");
  c.bevel(2, 5, 12, 5, METAL);
  c.rect(3, 4, 10, 2, "y");
  c.px(4, 3, "Y").px(7, 3, "Y").px(10, 3, "z");
  c.disc(4.5, 10.5, 1.5, ["n", "n", "k"]);
  c.disc(11.5, 10.5, 1.5, ["n", "n", "k"]);
});

const lamp = wall("lamp", 2, 2, (c, i) => {
  c.vline(7, 0, 4, "n").vline(8, 0, 4, "n");
  c.bevel(4, 4, 8, 2, METAL);
  c.rect(5, 6, 6, 6, i ? "A" : "a");
  c.vline(5, 6, 6, "b").vline(10, 6, 6, "b");
  c.px(7, 8, "h").px(8, 9, i ? "h" : "A");
  c.bevel(4, 12, 8, 2, METAL);
});

const motto = wall("motto", 1, 0, (c) => {
  c.bevel(0, 2, 16, 12, AMBER);
  c.rect(2, 4, 12, 8, "h");
  // 文字（縦書き3行）
  for (const x of [4, 7, 10]) for (let y = 5; y < 11; y += 2) c.hline(x, y, 2, "k");
  c.px(12, 10, "R");
});

/** 地上の猫小屋の上に出す「入れるよ」の吹き出し（扉と「！」）。家に入るまで出す。 */
const houseHint = make("house-hint", 14, 14, 1, 0, (c) => {
  c.bevel(1, 1, 12, 9, ["h", "h", "S"]);
  // しっぽ（下向き）
  c.hline(5, 10, 4, "h").hline(6, 11, 2, "h");
  // 扉
  c.rect(3, 3, 4, 6, "w").vline(3, 3, 6, "W").px(6, 6, "A");
  // 「！」
  c.vline(9, 3, 4, "a").px(9, 8, "a");
});

/** 部屋の背景と家具（furniture-<id>）。 */
export const houseSprites: SpriteDef[] = [
  room,
  houseHint,
  cushion,
  clock,
  desk,
  specimens,
  stove,
  map,
  tower,
  model,
  safe,
  lamp,
  sofa,
  motto,
];
