// 縦穴（地上から、最前線の岩の上まで）と、その底が広がった最前線の部屋（掘削機が岩の上に立つ）。
import { Graphics, type Container } from "pixi.js";
import { SHAFT_LEFT, SHAFT_W } from "./scene-logic";
import { GROUND_Y, SHAFT_X, type Rect } from "./world";

export class Shaft {
  private readonly shaft = new Graphics();
  private readonly chamber = new Graphics();
  private drawnFaceY = Number.NaN;

  constructor(dug: Container, chamberView: Container) {
    dug.addChild(this.shaft);
    chamberView.addChild(this.chamber);
  }

  /** 岩（face）の位置が変わったときだけ描き直す。room：岩の上の部屋。 */
  update(face: Rect, room: Rect): void {
    if (face.y === this.drawnFaceY) return;
    this.drawnFaceY = face.y;
    this.drawShaft(face.y);
    this.drawChamber(room);
  }

  private drawShaft(faceTop: number): void {
    const top = GROUND_Y + 2;
    const bottom = Math.max(top, faceTop);
    const g = this.shaft.clear();
    g.rect(SHAFT_LEFT, top, SHAFT_W, bottom - top).fill(0x0d0a07);
    g.rect(SHAFT_LEFT, top, 4, bottom - top).fill(0x2b241b);
    g.rect(SHAFT_LEFT + SHAFT_W - 4, top, 4, bottom - top).fill(0x2b241b);
    g.rect(SHAFT_X - 10, top, 2, bottom - top).fill(0x474a53);
    g.rect(SHAFT_X + 8, top, 2, bottom - top).fill(0x474a53);
    for (let y = top + 24; y < bottom; y += 48) {
      g.rect(SHAFT_LEFT + 4, y, SHAFT_W - 8, 3).fill(0x3a3127);
    }
  }

  private drawChamber(room: Rect): void {
    const g = this.chamber.clear();
    g.rect(room.x, room.y, room.w, room.h).fill(0x1a140e);
    g.rect(room.x, room.y, room.w, 6).fill(0x5a3a1e);
    g.rect(room.x, room.y, 6, room.h).fill(0x2b241b);
    g.rect(room.x + room.w - 6, room.y, 6, room.h).fill(0x2b241b);
    // 明かり
    const lx = room.x + room.w - 24;
    g.circle(lx + 3, room.y + 12, 30).fill({ color: 0xf2a33a, alpha: 0.1 });
    g.rect(lx, room.y + 6, 6, 6).fill(0xffd98a);
  }
}
