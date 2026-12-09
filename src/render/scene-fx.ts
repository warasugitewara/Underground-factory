// 演出：クリックした場所から浮かぶ「+X G」と、飛び散る岩のかけら。
// 文字は画面座標の上層に描く（拡大率に関係なく読みやすい大きさにするため）。
import { Container, Graphics, type Text } from "pixi.js";
import { label } from "./scene-terrain";

type Pt = { x: number; y: number };
interface Floater {
  text: Text;
  world: Pt;
  age: number;
}
interface Chip {
  g: Graphics;
  world: Pt;
  vx: number;
  vy: number;
  age: number;
}

const FLOAT_S = 1.1;
const FLOAT_RISE = 56; // 画面 px
const CHIP_S = 0.6;
const GRAVITY = 900; // ワールド px/秒²

export class Fx {
  readonly screen = new Container(); // 画面座標
  readonly world = new Container(); // ワールド座標
  private floaters: Floater[] = [];
  private chips: Chip[] = [];

  float(text: string, at: Pt, color = 0xf2a33a, size = 22): void {
    const tx = label(text, size, color);
    tx.anchor.set(0.5, 1);
    this.screen.addChild(tx);
    this.floaters.push({ text: tx, world: { ...at }, age: 0 });
  }

  chipsAt(at: Pt, color: number): void {
    for (let i = 0; i < 6; i++) {
      const g = new Graphics().rect(-2, -2, 4, 4).fill(color);
      const a = -Math.PI / 2 + (i - 2.5) * 0.35;
      const v = 140 + (i % 3) * 40;
      this.world.addChild(g);
      this.chips.push({ g, world: { ...at }, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0 });
    }
  }

  update(dt: number, toScreen: (p: Pt) => Pt): void {
    this.floaters = this.floaters.filter((f) => {
      f.age += dt;
      if (f.age >= FLOAT_S) {
        f.text.destroy();
        return false;
      }
      const k = f.age / FLOAT_S;
      const p = toScreen(f.world);
      f.text.position.set(Math.round(p.x), Math.round(p.y - FLOAT_RISE * k));
      f.text.alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      return true;
    });
    this.chips = this.chips.filter((c) => {
      c.age += dt;
      if (c.age >= CHIP_S) {
        c.g.destroy();
        return false;
      }
      c.vy += GRAVITY * dt;
      c.world.x += c.vx * dt;
      c.world.y += c.vy * dt;
      c.g.position.set(Math.round(c.world.x), Math.round(c.world.y));
      c.g.alpha = 1 - c.age / CHIP_S;
      return true;
    });
  }
}
