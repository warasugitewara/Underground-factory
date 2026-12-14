// 地上の猫小屋の上の目印：吹き出しと「押すと家に入れる」。まだ家に入ったことがない（家具が買えるように
// なってからまだ入っていない）あいだだけ出す（core/house.ts の houseNews）。入ると消える。
import { Container, Sprite } from "pixi.js";
import { t } from "../content/strings";
import { houseNews } from "../core/house";
import type { GameState } from "../core/types";
import { PX } from "./scene-logic";
import { label } from "./scene-terrain";
import type { SpriteTextures } from "./textures";
import { SURFACE_SPOTS } from "./world";

/** 吹き出しの上下のゆれ（ワールド px）と速さ（ラジアン/秒）。 */
const BOB = 3;
const BOB_SPEED = 3;

export class HouseHintView {
  readonly view = new Container();
  private readonly bubble: Sprite;

  constructor(tex: SpriteTextures) {
    const h = SURFACE_SPOTS.catHouse;
    this.bubble = new Sprite(tex.first("house-hint"));
    this.bubble.anchor.set(0.5, 1);
    this.bubble.scale.set(PX);
    this.bubble.position.set(h.x + h.w / 2, h.y + 4);
    const text = label(t("ui.house.mapHint"), 13, 0xffd98a);
    text.anchor.set(0.5, 1);
    text.position.set(h.x + h.w / 2, h.y - 14 * PX);
    this.view.addChild(this.bubble, text);
    this.view.visible = false;
  }

  /** still：動きを減らす設定（ゆらさない）。 */
  update(s: GameState, time: number, still = false): void {
    this.view.visible = houseNews(s);
    if (!this.view.visible) return;
    const h = SURFACE_SPOTS.catHouse;
    const dy = still ? 0 : Math.round(Math.sin(time * BOB_SPEED) * BOB);
    this.bubble.y = h.y + 4 + dy;
  }
}
