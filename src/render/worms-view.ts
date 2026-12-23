// 地底のワーム（C6）をマップに描く。押せば倒せる（倒したお金は scene が出す）。
import { Container, type Sprite } from "pixi.js";
import type { GameState } from "../core/types";
import { pixelSprite } from "./draw-helpers";
import { PX } from "./scene-logic";
import type { SpriteTextures } from "./textures";
import type { WorldLayout } from "./world";

/** ワームを押せる半径（ワールド px）。 */
const WORM_HIT_R = 22;

export class WormsView {
  readonly view = new Container();
  private sprites = new Map<number, Sprite>();
  private spots: { id: number; x: number; y: number; golden: boolean }[] = [];

  constructor(private tex: SpriteTextures) {}

  update(s: GameState, layout: WorldLayout, time: number): void {
    const alive = new Set<number>();
    this.spots = [];
    for (const w of s.worms.list) {
      const rect = layout.layers.find((l) => l.id === w.layer)?.rect;
      if (!rect) continue;
      alive.add(w.id);
      let sp = this.sprites.get(w.id);
      if (!sp) {
        sp = pixelSprite(this.tex.first(w.golden ? "worm-gold" : "worm"), 0.5);
        this.sprites.set(w.id, sp);
        this.view.addChild(sp);
      }
      const x = Math.round(rect.x + w.u * rect.w);
      const y = Math.round(rect.y + w.v * rect.h);
      // 吸った分が増えるほど少し大きく（最大1.5倍）
      const grow = 1 + Math.min(0.5, (s.now - w.since) / 3_600_000 / 2);
      sp.texture = this.tex.at(w.golden ? "worm-gold" : "worm", time + w.id * 0.37);
      sp.scale.set(PX * grow);
      sp.position.set(x, y);
      this.spots.push({ id: w.id, x, y, golden: w.golden });
    }
    for (const [id, sp] of this.sprites) {
      if (alive.has(id)) continue;
      sp.destroy();
      this.sprites.delete(id);
    }
  }

  /** ワームの上なら、その id と位置を返す。 */
  hit(p: { x: number; y: number }): { id: number; x: number; y: number; golden: boolean } | null {
    let best: (typeof this.spots)[number] | null = null;
    let bestD = WORM_HIT_R;
    for (const w of this.spots) {
      const d = Math.hypot(p.x - w.x, p.y - w.y);
      if (d <= bestD) [best, bestD] = [w, d];
    }
    return best;
  }
}
