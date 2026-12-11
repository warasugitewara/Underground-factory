// 演出：クリックした場所から浮かぶ「+X G」と、飛び散る岩のかけら。フィーバーのコンボの光の輪。
// 文字は画面座標の上層に描く（拡大率に関係なく読みやすい大きさにするため）。
import { Container, Graphics, type Text } from "pixi.js";
import { label } from "./scene-terrain";

type Pt = { x: number; y: number };
interface Floater {
  text: Text;
  world: Pt;
  age: number;
}
interface Ring {
  g: Graphics;
  color: number;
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
const RING_S = 0.7;
const RING_R0 = 10; // ワールド px
const RING_R1 = 90;
const RING_W = 4;

export class Fx {
  readonly screen = new Container(); // 画面座標
  readonly world = new Container(); // ワールド座標
  private floaters: Floater[] = [];
  private chips: Chip[] = [];
  private rings: Ring[] = [];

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

  /** 広がって消える光の輪（RING_S 秒）。コンボのときの、ふつうより強い演出。 */
  ring(at: Pt, color: number): void {
    const g = new Graphics().circle(0, 0, RING_R0).stroke({ width: RING_W, color });
    g.position.set(Math.round(at.x), Math.round(at.y));
    this.world.addChild(g);
    this.rings.push({ g, color, age: 0 });
  }

  update(dt: number, toScreen: (p: Pt) => Pt): void {
    this.rings = this.rings.filter((r) => {
      r.age += dt;
      if (r.age >= RING_S) {
        r.g.destroy();
        return false;
      }
      const k = r.age / RING_S;
      const radius = RING_R0 + (RING_R1 - RING_R0) * (1 - (1 - k) * (1 - k));
      r.g.clear().circle(0, 0, radius).stroke({ width: RING_W, color: r.color });
      r.g.alpha = 1 - k;
      return true;
    });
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
