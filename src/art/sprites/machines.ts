import type { SpriteDef } from "../types";
import { AMBER, METAL, ORE, STONE, TEAL, WOOD, make, type Canvas } from "./draw";

/** 縦に刺さるドリルの刃。らせん縞は i で回る。 */
function bit(c: Canvas, cx: number, top: number, hw0: number, rows: number, i: number): void {
  for (let r = 0; r < rows; r++) {
    const hw = Math.max(0, hw0 - Math.floor(r / 2));
    for (let x = cx - hw; x <= cx + hw; x++) {
      const stripe = (x - cx + r + i * 2 + 16) % 4 < 2;
      c.px(x, top + r, x === cx + hw && hw > 0 ? "n" : stripe ? "M" : "m");
    }
  }
}

const drill = make("drill", 16, 16, 2, 4, (c, i) => {
  c.bevel(1, 13, 14, 2, STONE);
  c.bevel(3, 1 + i, 10, 4, METAL);
  c.hline(4, 3 + i, 4, "n");
  c.px(10, 2 + i, "A").px(11, 2 + i, "a");
  bit(c, 8, 5 + i, 3, 7, i);
  c.px(2, 12, "y").px(3, 12, "Y").px(12, 12, "y").px(13, 12, "z");
});

const drillFast = make("drill-fast", 16, 16, 2, 8, (c, i) => {
  c.bevel(1, 13, 14, 2, STONE);
  c.bevel(2, 1 + i, 12, 5, METAL);
  c.hline(3, 2 + i, 10, "a");
  c.hline(3, 4 + i, 5, "n");
  c.px(11, 4 + i, "T").px(12, 4 + i, "t");
  bit(c, 5, 6 + i, 2, 6, i);
  bit(c, 10, 6 + i, 2, 6, i + 1);
  if (i) c.px(7, 12, "A").px(13, 11, "A");
  c.px(2, 12, "y").px(14, 12, "Y");
});

const digger = make("digger", 16, 16, 2, 4, (c, i) => {
  // 履帯
  c.bevel(6, 10, 9, 4, METAL);
  for (let x = 7 + i; x <= 13; x += 2) c.px(x, 13, "n");
  c.disc(8, 12, 1.2, METAL).disc(12, 12, 1.2, METAL);
  // 本体（琥珀色の塗装）
  c.bevel(8, 4, 7, 6, AMBER);
  c.rect(11, 5, 3, 3, "t").px(11, 5, "T");
  c.px(9, 2, "m").px(9, 3, "m");
  c.hline(9, 8, 5, "b");
  // アーム
  c.hline(6, 7, 2, "m");
  // バケットホイール
  c.disc(4, 7, 2.4, METAL);
  c.px(4, 7, "n");
  const teeth: [number, number][] = i
    ? [
        [2, 5],
        [6, 5],
        [2, 9],
        [6, 9],
      ]
    : [
        [4, 4],
        [4, 10],
        [1, 7],
      ];
  for (const [x, y] of teeth) c.px(x, y, "M");
  c.px(1, 11, "y").px(2, 12, "z");
});

const belt = make(
  "belt",
  16,
  16,
  4,
  8,
  (c, i) => {
    c.bevel(0, 4, 16, 2, METAL);
    c.rect(0, 6, 16, 5, "n");
    for (let x = 0; x < 16; x++) {
      const p = (x - i * 2 + 16) % 8;
      if (p === 0 || p === 1) c.vline(x, 6, 5, "m");
      if (p === 4 || p === 5) {
        c.px(x, 8, p === 4 ? "Y" : "y").px(x, 7, p === 4 ? "y" : "z");
        c.px(x, 9, "z");
      }
    }
    c.bevel(0, 11, 16, 2, METAL);
    for (let x = 1; x < 16; x += 4) c.px(x, 5, "n").px(x, 12, "n");
    c.hline(0, 13, 16, "q");
  },
  false,
);

/** 車輪のボルトの位置（時計回り）。トロッコが右へ走るように回る。 */
const CART_BOLT = [
  [0, -1],
  [1.5, 0],
  [0.5, 1],
  [-1.5, 0],
] as const;

/**
 * 走るトロッコ。枕木が左へ流れ、車輪のボルトが回り、車体は継ぎ目で1マス跳ねて、
 * 積んだ鉱石は1こま遅れて跳ねる（プレイヤーの声「トロッコにアニメーション欲しい」）。
 */
const cart = make("cart", 16, 16, 4, 6, (c, i) => {
  const body = i === 1 ? -1 : 0;
  const ore = i === 2 ? -1 : 0;
  c.hline(0, 13, 16, "n");
  for (let x = 0; x < 16; x++) if ((x + i) % 4 === 1) c.px(x, 14, "w");
  c.ellipse(8, 6 + body + ore, 5, 2.6, ORE);
  c.hline(1, 7 + body, 14, "M");
  c.bevel(2, 8 + body, 12, 4, METAL);
  c.hline(2, 10 + body, 12, "n");
  c.px(3, 9 + body, "A");
  for (const cx of [4.5, 11.5]) {
    c.disc(cx, 12, 1.5, ["M", "m", "n"]);
    const [dx, dy] = CART_BOLT[i]!;
    c.px(Math.floor(cx + dx), 12 + dy, "A");
  }
});

const smelter = make("smelter", 16, 16, 2, 5, (c, i) => {
  c.bevel(10, 1, 3, 4, STONE);
  c.bevel(2, 4, 12, 10, STONE);
  c.hline(3, 7, 10, "q").hline(3, 10, 3, "q").hline(10, 10, 3, "q");
  c.rect(5, 8, 6, 6, "k");
  c.rect(6, 9, 4, 5, "g");
  c.rect(6, 11, 4, 3, "f");
  if (i) c.px(8, 10, "F").px(7, 11, "F").px(9, 13, "g").px(6, 10, "f");
  else c.px(7, 10, "F").px(8, 11, "F").px(6, 13, "g").px(9, 10, "f");
  c.px(8, 13, "F");
  if (i) c.px(12, 0, "S").px(11, 0, "s");
  else c.px(11, 0, "S");
});

const sorter = make("sorter", 16, 16, 2, 3, (c, i) => {
  c.hline(3, 1, 10, "M").hline(4, 2, 8, "m").hline(5, 3, 6, "m").hline(6, 4, 4, "n");
  c.bevel(2, 5, 12, 8, METAL);
  c.line(8, 5, i ? 12 : 4, 9, "A");
  for (const [k, x] of [4, 8, 12].entries()) {
    c.rect(x - 1, 11, 3, 2, "q");
    const lit = i ? k === 2 : k === 0;
    c.px(x, 7, lit ? "T" : "u");
  }
  c.px(8, 13, "q");
});

const elevator = make("elevator", 16, 16, 2, 2, (c, i) => {
  c.vline(3, 3, 11, "m").vline(12, 3, 11, "m");
  c.vline(2, 3, 11, "M").vline(13, 3, 11, "n");
  for (let y = 4; y < 13; y += 3) c.line(4, y, 11, y + 3, "n");
  c.hline(2, 2, 12, "n");
  c.disc(8, 2.5, 2, METAL);
  c.px(8, 2, "n");
  const y = i ? 9 : 6;
  c.vline(8, 4, y - 4, "n");
  c.bevel(5, y, 6, 5, WOOD);
  c.rect(6, y + 1, 4, 2, "k");
  c.px(7, y + 1, "a");
  c.hline(1, 14, 14, "q");
});

const genCoal = make("gen-coal", 16, 16, 2, 4, (c, i) => {
  c.bevel(9, 1, 3, 5, METAL);
  c.ellipse(7, 8, 6, 3.2, METAL);
  c.vline(4, 6, 6, "n").vline(9, 6, 6, "n");
  c.bevel(2, 11, 12, 3, STONE);
  c.rect(4, 12, 3, 1, i ? "F" : "f");
  c.px(11, 12, "q").px(12, 12, "n").px(10, 12, "n");
  c.px(13, 6, i ? "T" : "t").px(14, 5, i ? "t" : "T");
  if (i) c.px(10, 0, "S");
});

const genHydro = make(
  "gen-hydro",
  16,
  16,
  2,
  4,
  (c, i) => {
    c.disc(7.5, 6.5, 5.2, WOOD);
    c.disc(7.5, 6.5, 3.2, ["v", "q", "q"]);
    for (let k = 0; k < 8; k++) {
      const a = ((k * 45 + i * 22.5) * Math.PI) / 180;
      const ex = Math.round(7.5 + Math.cos(a) * 4.6);
      const ey = Math.round(6.5 + Math.sin(a) * 4.6);
      c.line(7, 6, ex, ey, "W");
      c.rect(ex - 1, ey - 1, 2, 2, "L");
    }
    c.disc(7.5, 6.5, 1.2, METAL);
    c.hline(0, 12, 16, "L").rect(0, 13, 16, 2, "l");
    c.px(2 + i * 2, 13, "L")
      .px(9 + i * 2, 14, "L")
      .px(5 - i, 12, "T");
    c.px(14, 5, "t").px(14, 6, "T");
  },
  false,
);

const genGeo = make("gen-geo", 16, 16, 2, 4, (c, i) => {
  c.ellipse(8, 12, 7, 2.8, STONE);
  c.rect(4, 12, 8, 2, "g");
  c.hline(4, 12, 8, "f");
  c.px(5 + i * 3, 13, "F").px(9 - i * 2, 12, "F");
  c.bevel(6, 4, 4, 8, METAL);
  c.hline(5, 4, 6, "M");
  c.px(12, 8, i ? "T" : "t").px(13, 7, i ? "t" : "T");
  c.px(7 + i, 2, "h")
    .px(8 - i, 1, "S")
    .px(9, 0, "S");
});

const autoFeeder = make("auto-feeder", 16, 16, 2, 2, (c, i) => {
  c.rect(4, 1, 8, 6, "L");
  c.hline(4, 1, 8, "T").vline(4, 1, 6, "T");
  c.px(6, 5, "a").px(8, 4, "b").px(9, 5, "a").px(7, 3, "a").px(10, 3, "b");
  c.bevel(6, 7, 4, 2, METAL);
  c.px(8, i ? 10 : 9, "a");
  c.bevel(2, 11, 12, 3, ["R", "r", "D"]);
  c.px(5, 10, "a").px(7, 10, "b").px(10, 10, "a").px(11, 10, "b");
});

const ancient = make("ancient-machine", 16, 16, 2, 2, (c, i) => {
  c.bevel(4, 4, 8, 9, ["X", "x", "n"]);
  c.hline(2, 13, 12, "q");
  const lit: [number, number][] = i
    ? [
        [6, 6],
        [9, 7],
        [6, 10],
        [9, 11],
      ]
    : [
        [9, 6],
        [6, 8],
        [9, 9],
        [7, 11],
      ];
  c.px(6, 6, "u").px(9, 7, "u").px(6, 10, "u").px(9, 11, "u");
  c.px(9, 6, "u").px(6, 8, "u").px(9, 9, "u").px(7, 11, "u");
  for (const [x, y] of lit) c.px(x, y, "T").px(x, y + 1, "t");
  c.disc(8, 1.6, 1.4, TEAL);
  c.px(2, 5 + i, "x").px(13, 8 - i, "x");
});

export const machineSprites: SpriteDef[] = [
  drill,
  drillFast,
  digger,
  belt,
  cart,
  smelter,
  sorter,
  elevator,
  genCoal,
  genHydro,
  genGeo,
  autoFeeder,
  ancient,
];
