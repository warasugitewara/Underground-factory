// 動くもの：鉱脈フィーバーの光る鉱脈と、地上を歩く猫。
import { Container, Graphics, type Sprite } from "pixi.js";
import type { CatPose } from "../art/sprites/cat";
import { catSpriteName } from "../art/sprites/cat-look";
import type { GameState } from "../core/types";
import { pixelSprite } from "./draw-helpers";
import {
  CAT_HISS_S,
  CAT_PET_S,
  catAngryAt,
  catHeartAt,
  catHissShake,
  catPetCount,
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
    this.sprite = pixelSprite(tex.first("fever-vein"), 0.5);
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
  /** 最近なでた時刻（しつこさを数える）と、威嚇した時刻。 */
  private recentPets: number[] = [];
  private hissAt = Number.NEGATIVE_INFINITY;
  /** 威嚇の怒りマーク（ハートと同じ、猫より前）。 */
  private angry: Sprite;
  /** 動きを減らす設定（はねない・ハートは上がらない）。 */
  still = false;

  constructor(private tex: SpriteTextures) {
    this.sprite = pixelSprite(tex.first("cat-walk"), 0.5, 1);
    for (let i = 0; i < CAT_HEARTS; i++) {
      const s = pixelSprite(tex.first("cat-heart"), 0.5, 1);
      s.visible = false;
      this.hearts.addChild(s);
      this.heartSprites.push({ s, at: Number.NEGATIVE_INFINITY, x: 0, y: 0 });
    }
    this.angry = pixelSprite(tex.first("cat-angry"), 0.5, 1);
    this.angry.visible = false;
    this.hearts.addChild(this.angry);
  }

  /** 頭の上の点（ワールド座標。浮かべる文字の位置）。 */
  head(): { x: number; y: number } {
    return { x: Math.round(this.x + this.dir * 5 * PX), y: GROUND_Y + 2 - 16 * PX - 4 };
  }

  /** 世界の点 p が猫の上か（絵の四角＋少しの余白）。 */
  hit(p: { x: number; y: number }): boolean {
    const half = (16 * PX) / 2 + CAT_HIT_PAD;
    const bottom = GROUND_Y + 2 + CAT_HIT_PAD;
    const top = GROUND_Y + 2 - 16 * PX - CAT_HIT_PAD;
    return Math.abs(p.x - this.x) <= half && p.y >= top && p.y <= bottom;
  }

  /**
   * 猫をなでた：座って目を細め、はねて、頭の上にハートが浮かぶ（飾りだけ。数字は変わらない）。
   * しつこくなですぎると威嚇する（"hiss"）。威嚇のあいだはなでても反応しない（"ignored"）。
   */
  pet(): "pet" | "hiss" | "ignored" {
    if (this.hissing) return "ignored";
    const count = catPetCount(this.recentPets, this.time);
    this.recentPets = count.recent;
    if (count.hiss) {
      this.hissAt = this.time;
      this.petAt = Number.NEGATIVE_INFINITY;
      return "hiss";
    }
    this.petAt = this.time;
    const h = this.heartSprites[this.nextHeart]!;
    this.nextHeart = (this.nextHeart + 1) % this.heartSprites.length;
    h.at = this.time;
    // 頭の上（向いている側に少し寄せる）
    h.x = Math.round(this.x + this.dir * 6 * PX);
    h.y = GROUND_Y + 2 - 16 * PX - 2;
    return "pet";
  }

  update(s: GameState, time: number, dt: number): void {
    this.time = time;
    const pose = this.nextPose(s.cat.mood);
    if (pose === "walk") this.walk(dt);
    this.drawCat(catSpriteName(pose, s.house.coat, s.house.collar));
    this.drawAngry();
    this.drawHearts();
  }

  /** 威嚇しているところか。 */
  private get hissing(): boolean {
    return this.time - this.hissAt < CAT_HISS_S;
  }
  /** なでられて反応しているところか（威嚇を始めると終わる）。 */
  private get petting(): boolean {
    return this.time - this.petAt < CAT_PET_S;
  }

  /** いまの姿勢。威嚇となでられた反応は、歩く・寝る・食べるより先。 */
  private nextPose(mood: number): CatPose {
    const now = this.time * 1000;
    this.brain = this.brain ? stepCat(this.brain, mood, now) : newCatBrain(mood);
    if (this.hissing) return "hiss";
    return this.petting ? "pet" : this.brain.pose;
  }

  /** 猫小屋の区画の端まで行ったら、向きを変える。 */
  private walk(dt: number): void {
    this.x += this.dir * CAT_SPEED * dt;
    if (this.x > CAT_X_MAX) [this.x, this.dir] = [CAT_X_MAX, -1];
    if (this.x < CAT_X_MIN) [this.x, this.dir] = [CAT_X_MIN, 1];
  }

  /** look：いまの姿勢と見た目の絵。震えとはねは、反応の始めだけ（そのほかは 0）。 */
  private drawCat(look: string): void {
    const { sprite, still, time } = this;
    const frozen = still && (this.hissing || this.petting);
    sprite.texture = frozen ? this.tex.first(look) : this.tex.at(look, time);
    sprite.scale.x = PX * this.dir;
    sprite.position.set(
      Math.round(this.x) + catHissShake(time - this.hissAt, still),
      GROUND_Y + 2 + catPetHop(time - this.petAt, still),
    );
  }

  private drawAngry(): void {
    const at = catAngryAt(this.time - this.hissAt, this.still);
    this.angry.visible = !!at;
    if (!at) return;
    this.angry.position.set(
      Math.round(this.x + this.dir * 7 * PX),
      GROUND_Y + 2 - 16 * PX + 4 + at.dy,
    );
    this.angry.scale.set(PX * at.scale);
  }

  private drawHearts(): void {
    for (const h of this.heartSprites) {
      const at = catHeartAt(this.time - h.at, this.still);
      h.s.visible = !!at;
      if (!at) continue;
      h.s.position.set(h.x + at.dx, h.y + at.dy);
      h.s.alpha = at.alpha;
    }
  }
}
