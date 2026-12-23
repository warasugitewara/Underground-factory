// マップのスロット用の 16x16 版（32x32 の建物は地上の固定建物にだけ使う）と、ベルトに載せる 8x8 の品物。
// マップ上のドット密度を 1 種類（2 倍）にそろえるため。
import type { SpriteDef } from "../types";
import {
  AMBER,
  BRICK,
  DARK_METAL,
  DARK_STONE,
  METAL,
  ORE,
  PINK,
  STONE,
  WOOD,
  make,
  sprite,
} from "./draw";

const shipDepotSmall = make("ship-depot-small", 16, 16, 1, 0, (c) => {
  // 木箱
  c.bevel(1, 9, 7, 6, WOOD);
  c.line(2, 10, 6, 13, "v").line(6, 10, 2, 13, "v");
  c.bevel(2, 5, 5, 4, WOOD);
  c.hline(3, 6, 3, "v");
  // クレーン
  c.vline(9, 1, 14, "M");
  c.hline(9, 1, 6, "M");
  c.vline(14, 2, 3, "n");
  c.rect(13, 5, 3, 2, "a");
  // 積み荷
  c.bevel(10, 11, 5, 4, PINK);
  c.hline(10, 13, 5, "h");
});

const hqSmall = make("hq-small", 16, 16, 1, 0, (c) => {
  // アンテナ
  c.vline(3, 0, 4, "M");
  c.px(2, 0, "T").px(4, 0, "T");
  // 屋根と壁
  c.bevel(1, 4, 14, 3, DARK_METAL);
  c.bevel(2, 7, 12, 8, BRICK);
  // 窓と看板とドア
  c.rect(3, 10, 2, 2, "a").px(3, 10, "A");
  c.rect(11, 10, 2, 2, "a").px(11, 10, "A");
  c.bevel(5, 7, 6, 2, AMBER);
  c.rect(7, 10, 2, 5, "k");
  c.rect(7, 11, 2, 4, "a");
});

const blastFurnaceSmall = make("blast-furnace-small", 16, 16, 2, 5, (c, i) => {
  // 煙突とパイプ
  c.bevel(5, 0, 4, 5, STONE);
  c.bevel(12, 3, 2, 11, METAL);
  c.px(12, 7, i ? "T" : "t");
  // 炉本体
  c.bevel(1, 5, 11, 10, DARK_STONE);
  c.hline(2, 8, 9, "m");
  // 炉口
  c.rect(3, 9, 7, 6, "k");
  c.rect(4, 10, 5, 5, "g");
  c.rect(4, 12, 5, 3, "f");
  if (i) c.px(5, 11, "F").px(7, 12, "F").px(6, 14, "A");
  else c.px(7, 11, "F").px(5, 12, "F").px(7, 14, "A");
  if (i) c.px(6, 0, "S");
});

const oreSmall = make("ore-small", 8, 8, 1, 0, (c) => {
  c.ellipse(3.5, 4.5, 3, 2.3, ORE);
  c.px(2, 3, "h");
});

const ingotSmall = make("ingot-small", 8, 8, 1, 0, (c) => {
  c.hline(2, 2, 4, "Y");
  c.hline(1, 3, 6, "y");
  c.hline(1, 4, 6, "y");
  c.hline(1, 5, 6, "z");
  c.px(3, 2, "h");
});

/**
 * まとめた機械の印（機械の右上に重ねる）。改良型は鋼の札に白い山形（7x7）、上位型はひとまわり大きい
 * 金の星（11x11）。小さく描いても形で見分けられるように。
 */
const tier2Badge = sprite("tier-2", 7, 7, [
  [".kkkkk.", "knnnnnk", "knnhnnk", "knhnhnk", "khnnnhk", "knnnnnk", ".kkkkk."],
]);
const tier3Badge = sprite("tier-3", 11, 11, [
  [
    ".....k.....",
    "....kAk....",
    "...kAabk...",
    ".kkkAabkkk.",
    "kAAAaaaaabk",
    ".kAaaaaabk.",
    "..kAaaabk..",
    "..kAaaabk..",
    ".kAabkAabk.",
    ".kAbk.kAbk.",
    "..kk...kk..",
  ],
]);

export const smallSprites: SpriteDef[] = [
  tier2Badge,
  tier3Badge,
  shipDepotSmall,
  hqSmall,
  blastFurnaceSmall,
  oreSmall,
  ingotSmall,
];
