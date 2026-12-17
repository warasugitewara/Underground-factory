import { CONTENT } from "../content";
import { ORE_KEYS } from "./palette";
import { buildingSprites } from "./sprites/buildings";
import { CAT_POSES, catSprites, type CatPose } from "./sprites/cat";
import { catLookSprite } from "./sprites/cat-look";
import { extraSprites } from "./sprites/extras";
import { groundSprite } from "./sprites/ground";
import { houseSprites } from "./sprites/house";
import { itemSprites } from "./sprites/items";
import { machineSprites } from "./sprites/machines";
import { smallSprites } from "./sprites/small";
import { citySprites } from "./sprites/city";
import { surfaceSprites } from "./sprites/surface";
import type { SpriteDef } from "./types";

let cache: SpriteDef[] | null = null;
let byName: Map<string, SpriteDef> | null = null;

export function allSprites(): SpriteDef[] {
  if (!cache) {
    cache = [
      ...machineSprites,
      ...buildingSprites,
      ...itemSprites,
      ...catSprites,
      ...smallSprites,
      ...extraSprites,
      ...surfaceSprites,
      ...citySprites,
      ...houseSprites,
      ...CONTENT.layers.map((l, i) => groundSprite(l, i + 1)),
    ];
    byName = new Map(cache.map((s) => [s.name, s]));
  }
  return cache;
}

/** 猫の見た目の違いの名前（cat-<姿勢>~<毛色>~<首輪>：sprites/cat-look.ts の catSpriteName）。 */
const CAT_LOOK = /^cat-(\w+)~(\w+)~(\w+)$/;
/** 姿勢は cat.ts の一覧から読む（ここに姿勢を書き並べると、姿勢を足したときに置いていかれる）。 */
const isCatPose = (x: string): x is CatPose => Object.hasOwn(CAT_POSES, x);

export function getSprite(name: string): SpriteDef {
  allSprites();
  const s = byName?.get(name);
  if (s) return s;
  // 猫の見た目の違いは一覧に入れず、使うときに作る（cat-look.ts が覚えておく）
  const look = CAT_LOOK.exec(name);
  if (look && isCatPose(look[1]!)) return catLookSprite(look[1], look[2], look[3]);
  throw new Error(`unknown sprite: ${name}`);
}

/**
 * マップのスロットに描くスプライト名。16x16 より大きいもの（地上の固定建物用の 32x32）は
 * `<name>-small` の 16x16 版を使う（マップのドット密度を 1 種類にそろえるため）。
 */
export function slotSpriteName(name: string): string {
  const def = getSprite(name);
  if (def.w <= 16 && def.h <= 16) return name;
  const small = `${name}-small`;
  return byName?.has(small) ? small : name;
}

function mix(hex: string, f: number): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const ch = (v: number) => {
    const o = f >= 1 ? v + (255 - v) * (f - 1) : v * f;
    return Math.max(0, Math.min(255, Math.round(o)));
  };
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")}`;
}

/** 鉱石・インゴットの 3 色（Y/y/z）を層の色に差し替えた複製。形は変えない。 */
export function tintOre(base: SpriteDef, color: string): SpriteDef {
  return {
    ...base,
    palette: {
      ...base.palette,
      [ORE_KEYS.light]: mix(color, 1.4),
      [ORE_KEYS.mid]: color,
      [ORE_KEYS.dark]: mix(color, 0.6),
    },
  };
}
