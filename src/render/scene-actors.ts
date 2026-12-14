// 動くもの：鉱脈フィーバーの光る鉱脈と、地上を歩く猫。
import { catSpriteName } from "../art/sprites/cat-look";
import { Container, Graphics, Sprite } from "pixi.js";
import type { GameState } from "../core/types";
import { newCatBrain, PX, stepCat, type CatBrain } from "./scene-logic";
import type { SpriteTextures } from "./textures";
import { CAT_HOUSE, GROUND_Y, WORLD_W, type WorldLayout } from "./world";

/** フィーバーを押せる半径（ワールド px） */
const FEVER_HIT_R = 32;

export class FeverSpotView {
  readonly view = new Container();
  private glow = new Graphics();
  private sprite: Sprite;
  private at: { x: number; y: number } | null = null;

  constructor(private tex: SpriteTextures) {
    this.sprite = new Sprite(tex.first("fever-vein"));
    this.sprite.anchor.set(0.5);
    this.sprite.scale.set(PX);
    this.view.addChild(this.glow, this.sprite);
    this.view.visible = false;
  }

  /** glow は光の色（季節のあいだは季節の色：C13）。 */
  update(s: GameState, layout: WorldLayout, time: number, glow = 0xffd98a): void {
    const spot = s.fever.spot;
    const rect = spot && spot.expiresAt > s.now && layout.layers.find((l) => l.id === spot.layer);
    if (!spot || !rect) {
      this.at = null;
      this.view.visible = false;
      return;
    }
    const x = Math.round(rect.rect.x + spot.u * rect.rect.w);
    const y = Math.round(rect.rect.y + spot.v * rect.rect.h);
    this.at = { x, y };
    this.view.visible = true;
    this.view.position.set(x, y);
    this.sprite.texture = this.tex.at("fever-vein", time);
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    this.glow
      .clear()
      .circle(0, 0, 30 + pulse * 10)
      .fill({ color: glow, alpha: 0.12 + pulse * 0.12 })
      .circle(0, 0, 20)
      .fill({ color: 0xf2a33a, alpha: 0.25 });
  }

  /** 光る鉱脈の上なら、その位置を返す。 */
  hit(p: { x: number; y: number }): { x: number; y: number } | null {
    if (!this.at) return null;
    return Math.hypot(p.x - this.at.x, p.y - this.at.y) <= FEVER_HIT_R ? this.at : null;
  }
}

/** 猫は地上の右端、猫小屋の区画を歩く。 */
const CAT_X_MIN = CAT_HOUSE.x + 8;
const CAT_X_MAX = WORLD_W - 24;
const CAT_SPEED = 28;

export class CatView {
  readonly sprite: Sprite;
  private brain: CatBrain | null = null;
  private x = (CAT_X_MIN + CAT_X_MAX) / 2;
  private dir = 1;

  constructor(private tex: SpriteTextures) {
    this.sprite = new Sprite(tex.first("cat-walk"));
    this.sprite.anchor.set(0.5, 1);
    this.sprite.scale.set(PX);
  }

  update(s: GameState, time: number, dt: number): void {
    const now = time * 1000;
    this.brain = this.brain ? stepCat(this.brain, s.cat.mood, now) : newCatBrain(s.cat.mood);
    const pose = this.brain.pose;
    if (pose === "walk") {
      this.x += this.dir * CAT_SPEED * dt;
      if (this.x > CAT_X_MAX) [this.x, this.dir] = [CAT_X_MAX, -1];
      if (this.x < CAT_X_MIN) [this.x, this.dir] = [CAT_X_MIN, 1];
    }
    this.sprite.texture = this.tex.at(catSpriteName(pose, s.house.coat, s.house.collar), time);
    this.sprite.scale.x = PX * this.dir;
    this.sprite.position.set(Math.round(this.x), GROUND_Y + 2);
  }
}
