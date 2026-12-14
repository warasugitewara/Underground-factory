// 動くもの：鉱脈フィーバーの光る鉱脈と、地上を歩く猫。
import { Container, Graphics, Sprite } from "pixi.js";
import type { GameState } from "../core/types";
import {
  CAT_PET_S,
  catHeartAt,
  catPetHop,
  newCatBrain,
  PX,
  stepCat,
  type CatBrain,
} from "./scene-logic";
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

/** 猫を押せる広さ（猫の絵のまわりの余白。ワールド px）。 */
const CAT_HIT_PAD = 8;
/** 一度に浮かぶハートの数（続けて押したら古いものから使い回す）。 */
const CAT_HEARTS = 3;

export class CatView {
  readonly sprite: Sprite;
  /** なでたときのハート（猫より前）。 */
  readonly hearts = new Container();
  private brain: CatBrain | null = null;
  private x = (CAT_X_MIN + CAT_X_MAX) / 2;
  private dir = 1;
  private time = 0;
  private petAt = Number.NEGATIVE_INFINITY;
  private heartSprites: Array<{ s: Sprite; at: number; x: number; y: number }> = [];
  private nextHeart = 0;
  /** 動きを減らす設定（はねない・ハートは上がらない）。 */
  still = false;

  constructor(private tex: SpriteTextures) {
    this.sprite = new Sprite(tex.first("cat-walk"));
    this.sprite.anchor.set(0.5, 1);
    this.sprite.scale.set(PX);
    for (let i = 0; i < CAT_HEARTS; i++) {
      const s = new Sprite(tex.first("cat-heart"));
      s.anchor.set(0.5, 1);
      s.scale.set(PX);
      s.visible = false;
      this.hearts.addChild(s);
      this.heartSprites.push({ s, at: Number.NEGATIVE_INFINITY, x: 0, y: 0 });
    }
  }

  /** 世界の点 p が猫の上か（絵の四角＋少しの余白）。 */
  hit(p: { x: number; y: number }): boolean {
    const half = (16 * PX) / 2 + CAT_HIT_PAD;
    const bottom = GROUND_Y + 2 + CAT_HIT_PAD;
    const top = GROUND_Y + 2 - 16 * PX - CAT_HIT_PAD;
    return Math.abs(p.x - this.x) <= half && p.y >= top && p.y <= bottom;
  }

  /** 猫をなでた：座って目を細め、はねて、頭の上にハートが浮かぶ（飾りだけ。数字は変わらない）。 */
  pet(): void {
    this.petAt = this.time;
    const h = this.heartSprites[this.nextHeart]!;
    this.nextHeart = (this.nextHeart + 1) % this.heartSprites.length;
    h.at = this.time;
    // 頭の上（向いている側に少し寄せる）
    h.x = Math.round(this.x + this.dir * 6 * PX);
    h.y = GROUND_Y + 2 - 16 * PX - 2;
  }

  /** なでられて反応しているところか（通しテスト・カーソル用）。 */
  get petting(): boolean {
    return this.time - this.petAt < CAT_PET_S;
  }

  update(s: GameState, time: number, dt: number): void {
    this.time = time;
    const now = time * 1000;
    this.brain = this.brain ? stepCat(this.brain, s.cat.mood, now) : newCatBrain(s.cat.mood);
    const since = time - this.petAt;
    const petting = since < CAT_PET_S;
    const pose = petting ? "pet" : this.brain.pose;
    if (pose === "walk") {
      this.x += this.dir * CAT_SPEED * dt;
      if (this.x > CAT_X_MAX) [this.x, this.dir] = [CAT_X_MAX, -1];
      if (this.x < CAT_X_MIN) [this.x, this.dir] = [CAT_X_MIN, 1];
    }
    this.sprite.texture =
      this.still && petting ? this.tex.first("cat-pet") : this.tex.at(`cat-${pose}`, time);
    this.sprite.scale.x = PX * this.dir;
    this.sprite.position.set(
      Math.round(this.x),
      GROUND_Y + 2 + (petting ? catPetHop(since, this.still) : 0),
    );
    for (const h of this.heartSprites) {
      const at = catHeartAt(time - h.at, this.still);
      h.s.visible = !!at;
      if (!at) continue;
      h.s.position.set(h.x + at.dx, h.y + at.dy);
      h.s.alpha = at.alpha;
    }
  }
}
