// 空：夜の空と星の上に、昼の空と、朝焼け・夕焼けの空を重ねる。世界の外（上と右）の空まで続ける。
// 太陽・月・またたく星は、地上の建物のすぐ後ろ（scene-surface.ts）。
import { BufferImageSource, Graphics, Texture, type Container } from "pixi.js";
import type { SkyLight } from "../core/daytime";
import { pixelTiles } from "./draw-helpers";
import { fixedRandom, OUTSIDE_X, OUTSIDE_Y, PX } from "./scene-logic";
import { GROUND_Y, SURFACE_H, WORLD_W } from "./world";

/** 空の色（上から 6 段）。夜。 */
const NIGHT_BANDS = [0x111620, 0x141a25, 0x18202b, 0x1d2430, 0x232834, 0x2a2b33] as const;
/** 昼（夜の空と同じ段の分け方）。土の茶色に合うよう、少しくすんだ青。 */
const DAY_BANDS = [0x3f6d99, 0x4a79a3, 0x5786ad, 0x6693b5, 0x78a0ba, 0x8cabbb] as const;
/** 朝焼け・夕焼け（上は紫、地平線は橙）。 */
const GLOW_BANDS = [0x2e2c4c, 0x45355a, 0x6a4160, 0x96505c, 0xc0684f, 0xdc8a52] as const;
/** 朝焼け・夕焼けをいちばん濃くしたときの濃さ（下の空が少し透ける）。 */
const GLOW_MAX = 0.85;

/** 世界の中の空の星の数。 */
const STARS = 70;
/** 星が出る高さの下限（地平線の少し上まで）。 */
const STAR_BOTTOM = GROUND_Y - 40;
/** 世界の外の空の星の繰り返し（テクスチャのドット数。1 ドット＝世界の 2px）。 */
const STAR_TILE = { w: 256, h: 64 } as const;

/** 空と地上の地面の幅（世界の右の外まで）。 */
const FULL_W = WORLD_W + OUTSIDE_X;

export class Sky {
  private readonly day: Graphics;
  private readonly glow: Graphics;

  constructor(back: Container) {
    back.addChild(nightSky());
    // 世界の外の星：右の外（星の出る高さ）と、上の外
    const stars = starTexture();
    back.addChild(
      pixelTiles(stars, { x: WORLD_W, y: -OUTSIDE_Y, w: OUTSIDE_X, h: OUTSIDE_Y + STAR_BOTTOM }),
      pixelTiles(stars, { x: 0, y: -OUTSIDE_Y, w: WORLD_W, h: OUTSIDE_Y }),
    );
    // 夜の空（と星）の上に重ねて、濃さ（alpha）だけを毎フレーム変える（描き直さない）
    this.day = skyBands(DAY_BANDS);
    this.glow = skyBands(GLOW_BANDS);
    for (const g of [this.day, this.glow]) setAlpha(g, 0);
    back.addChild(this.day, this.glow);
  }

  /** 空の明るさ（毎フレーム呼んでよい）。 */
  setLight(light: SkyLight): void {
    setAlpha(this.day, light.day);
    setAlpha(this.glow, light.glow * GLOW_MAX);
  }
}

/** 濃さを変える。ほぼ 0 なら描かない（重ねた大きな四角を描く手間を省く）。 */
function setAlpha(g: Graphics, a: number): void {
  g.alpha = a;
  g.visible = a > 0.004;
}

/** 空の段（地平線まで）。いちばん上の色は、世界の上の外まで続ける。 */
function skyBands(bands: readonly number[]): Graphics {
  const g = new Graphics();
  const bh = Math.ceil(GROUND_Y / bands.length);
  g.rect(0, -OUTSIDE_Y, FULL_W, OUTSIDE_Y).fill(bands[0]!);
  bands.forEach((col, i) => g.rect(0, i * bh, FULL_W, Math.min(bh, GROUND_Y - i * bh)).fill(col));
  return g;
}

/** 夜の空と、決まった位置の星。地平線の下は地上の地面。 */
function nightSky(): Graphics {
  const g = skyBands(NIGHT_BANDS);
  const rnd = fixedRandom(12345);
  for (let i = 0; i < STARS; i++) {
    const x = Math.floor(rnd() * WORLD_W);
    const y = Math.floor(rnd() * STAR_BOTTOM);
    g.rect(x, y, 2, 2).fill({ color: 0xefe6d8, alpha: 0.25 + rnd() * 0.5 });
  }
  g.rect(0, GROUND_Y, FULL_W, SURFACE_H - GROUND_Y).fill(0x3b2a1c);
  g.rect(0, GROUND_Y, FULL_W, 2).fill(0x8a6a44);
  return g;
}

/** 世界の外の空に繰り返す星（決まった位置。1 ドット＝世界の 2px）。 */
function starTexture(): Texture {
  const { w, h } = STAR_TILE;
  const px = new Uint8Array(w * h * 4);
  // 世界の中の空と同じくらいの密度
  const count = Math.round((STARS * (w * PX * h * PX)) / (WORLD_W * STAR_BOTTOM));
  const rnd = fixedRandom(54321);
  for (let i = 0; i < count; i++) {
    const o = (Math.floor(rnd() * h) * w + Math.floor(rnd() * w)) * 4;
    px.set([0xef, 0xe6, 0xd8, Math.round(255 * (0.25 + rnd() * 0.5))], o);
  }
  const source = new BufferImageSource({ resource: px, width: w, height: h, scaleMode: "nearest" });
  return new Texture({ source });
}
