// 掘削の最前線の岩（押すと掘る）。鉱石の粒がきらめき、つるはしが時々振られ、ホバーで枠が光る。
import { Graphics, type Container, type Sprite, type TilingSprite } from "pixi.js";
import { pixelSprite, pixelTiles, place } from "./draw-helpers";
import { pickFrame, PX } from "./scene-logic";
import type { SpriteTextures } from "./textures";
import { FACE_H, FACE_W, type Rect } from "./world";

export class DigFace {
  private readonly rock: TilingSprite;
  private readonly frame = new Graphics();
  private readonly pick: Sprite;
  private hover = false;
  private time = 0;
  /** 最後に掘った時刻。 */
  private strikeAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly tex: SpriteTextures,
    view: Container,
  ) {
    // 掘削面は 96x48 の絵を 2 倍で1枚（並べて繰り返さない）
    this.rock = pixelTiles(tex.first("dig-face"), { x: 0, y: 0, w: FACE_W, h: FACE_H });
    this.pick = pixelSprite(tex.first("dig-pick"));
    view.addChild(this.rock, this.frame, this.pick);
  }

  setHover(h: boolean): void {
    this.hover = h;
  }

  /** 掘った（クリック）：つるはしを岩に当てる。 */
  strike(): void {
    this.strikeAt = this.time;
  }

  /** still：動きを減らす設定（つるはしは押したときだけ振る）。 */
  update(face: Rect, time: number, still: boolean): void {
    this.time = time;
    place(this.rock, face);
    this.rock.texture = still ? this.tex.first("dig-face") : this.tex.at("dig-face", time);
    this.pick.texture = this.tex.anim("dig-pick")[pickFrame(time, this.strikeAt, still)]!;
    // 当たるこまで刃先が面の真ん中に来る位置（刃先は絵の (33, 35) あたり）
    this.pick.position.set(face.x + face.w / 2 - 34 * PX, face.y + face.h / 2 - 30 * PX);
    this.drawFrame(face, time);
  }

  private drawFrame(face: Rect, time: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    const g = this.frame.clear();
    if (this.hover) {
      g.rect(face.x + 2, face.y + 2, face.w - 4, face.h - 4).stroke({
        width: 4,
        color: 0xffd98a,
        alpha: 0.75 + 0.25 * pulse,
      });
      g.rect(face.x, face.y, face.w, face.h).fill({ color: 0xf2a33a, alpha: 0.12 });
    } else {
      g.rect(face.x + 1, face.y + 1, face.w - 2, face.h - 2).stroke({
        width: 2,
        color: 0xf2a33a,
        alpha: 0.25 + 0.25 * pulse,
      });
    }
  }
}
