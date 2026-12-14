// スプライト登録簿（src/art）から pixi のテクスチャを作って持つ。
import { BufferImageSource, Texture } from "pixi.js";
import { toRgba } from "../art/build";
import { allSprites, getSprite, tintOre } from "../art/registry";
import type { SpriteDef } from "../art/types";
import type { Content } from "../content/types";

function frameTexture(def: SpriteDef, frame: number): Texture {
  const source = new BufferImageSource({
    resource: new Uint8Array(toRgba(def, frame).buffer),
    width: def.w,
    height: def.h,
    scaleMode: "nearest",
  });
  return new Texture({ source });
}

/** 地面の 2 バリエーションを市松に並べた 32x32（繰り返しが目立たないように）。 */
function groundTexture(def: SpriteDef): Texture {
  const a = toRgba(def, 0);
  const b = toRgba(def, 1);
  const W = def.w * 2;
  const out = new Uint8Array(W * def.h * 2 * 4);
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const src = (tx + ty) % 2 === 0 ? a : b;
      for (let y = 0; y < def.h; y++) {
        const row = src.subarray(y * def.w * 4, (y + 1) * def.w * 4);
        out.set(row, ((ty * def.h + y) * W + tx * def.w) * 4);
      }
    }
  }
  const source = new BufferImageSource({
    resource: out,
    width: W,
    height: def.h * 2,
    scaleMode: "nearest",
  });
  return new Texture({ source });
}

const hex = (rgb: number) => `#${rgb.toString(16).padStart(6, "0")}`;
/** ベルト（灰色）の上で見分けられるよう、層の色を明るくして鉱石・インゴットに使う。 */
function brighten(rgb: number, f: number): number {
  const ch = (v: number) => Math.min(255, Math.round(v * f));
  return (ch((rgb >> 16) & 255) << 16) | (ch((rgb >> 8) & 255) << 8) | ch(rgb & 255);
}

export class SpriteTextures {
  private frames = new Map<string, Texture[]>();
  private fps = new Map<string, number>();
  private ground = new Map<string, Texture>();
  private items = new Map<string, Texture>();

  constructor(c: Content) {
    for (const def of allSprites()) {
      if (def.name.startsWith("ground-")) {
        this.ground.set(def.name.slice("ground-".length), groundTexture(def));
        continue;
      }
      this.frames.set(
        def.name,
        def.frames.map((_, i) => frameTexture(def, i)),
      );
      this.fps.set(def.name, def.fps);
    }
    // ベルトの品物は 8x8（ほかと同じ 2 倍で描く）
    const ore = getSprite("ore-small");
    const ingot = getSprite("ingot-small");
    for (const l of c.layers) {
      this.items.set(`ore:${l.id}`, frameTexture(tintOre(ore, hex(brighten(l.color, 1.7))), 0));
      this.items.set(`ingot:${l.id}`, frameTexture(tintOre(ingot, hex(brighten(l.color, 1.7))), 0));
    }
  }

  /**
   * アニメのコマ。名前が無ければ例外（登録簿と同じ）。猫の見た目の違い（cat-<姿勢>~<毛色>~<首輪>）は
   * はじめて使うときに作る（登録簿の getSprite が作る）。
   */
  anim(name: string): Texture[] {
    const f = this.frames.get(name);
    if (f) return f;
    if (!name.includes("~")) throw new Error(`unknown sprite: ${name}`);
    const def = getSprite(name);
    const made = def.frames.map((_, i) => frameTexture(def, i));
    this.frames.set(name, made);
    this.fps.set(name, def.fps);
    return made;
  }
  first(name: string): Texture {
    return this.anim(name)[0]!;
  }
  /** t 秒時点のコマ。 */
  at(name: string, t: number, reverse = false): Texture {
    const f = this.anim(name);
    const fps = this.fps.get(name) ?? 0;
    if (f.length === 1 || fps <= 0) return f[0]!;
    let i = Math.floor(t * fps) % f.length;
    if (reverse) i = f.length - 1 - i;
    return f[i]!;
  }
  groundOf(layerId: string): Texture {
    return this.ground.get(layerId) ?? Texture.WHITE;
  }
  item(kind: "ore" | "ingot", layerId: string): Texture {
    return this.items.get(`${kind}:${layerId}`) ?? this.first(`${kind}-small`);
  }

  destroy(): void {
    const all = [
      ...[...this.frames.values()].flat(),
      ...this.ground.values(),
      ...this.items.values(),
    ];
    for (const t of all) t.destroy(true);
    this.frames.clear();
    this.ground.clear();
    this.items.clear();
  }
}
