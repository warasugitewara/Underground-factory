import { CONTENT } from "../content";
import { ORE_KEYS } from "./palette";
import { buildingSprites } from "./sprites/buildings";
import { catSprites } from "./sprites/cat";
import { groundSprite } from "./sprites/ground";
import { itemSprites } from "./sprites/items";
import { machineSprites } from "./sprites/machines";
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
      ...CONTENT.layers.map((l, i) => groundSprite(l, i + 1)),
    ];
    byName = new Map(cache.map((s) => [s.name, s]));
  }
  return cache;
}

export function getSprite(name: string): SpriteDef {
  allSprites();
  const s = byName?.get(name);
  if (!s) throw new Error(`unknown sprite: ${name}`);
  return s;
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
