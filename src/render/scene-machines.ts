// 機械：1 台ずつスプライトを持ち、コマ送りする。画面外は visible=false（カリング）。
import { Container, Sprite, type Text } from "pixi.js";
import { t } from "../content/strings";
import type { Content, MachineDef } from "../content/types";
import type { GameState } from "../core/types";
import { intersects, PX } from "./scene-logic";
import { label } from "./scene-terrain";
import type { SpriteTextures } from "./textures";
import type { Rect, WorldLayout } from "./world";

interface Entry {
  sprite: Sprite;
  name: string;
  rect: Rect;
  phase: number;
}

export class Machines {
  readonly view = new Container();
  readonly labels = new Container();
  private entries = new Map<number, Entry>();
  private defs: Map<string, MachineDef>;
  private overflowTexts: Text[] = [];

  constructor(
    c: Content,
    private tex: SpriteTextures,
  ) {
    this.defs = new Map(c.machines.map((m) => [m.id, m]));
  }

  update(s: GameState, layout: WorldLayout, view: Rect, time: number): void {
    const seen = new Set<number>();
    for (const m of s.machines) {
      const rect = layout.slots.get(m.id);
      const def = this.defs.get(m.type);
      if (!rect || !def) continue;
      seen.add(m.id);
      let e = this.entries.get(m.id);
      if (!e || e.name !== def.sprite) {
        e?.sprite.destroy();
        const sprite = new Sprite(this.tex.first(def.sprite));
        // 16px は 2 倍、32px の大型スプライトは等倍でスロット（48px）に収める
        const scale = sprite.texture.width > 16 ? 1 : PX;
        sprite.scale.set(scale);
        e = { sprite, name: def.sprite, rect, phase: (m.id * 0.37) % 1 };
        this.entries.set(m.id, e);
        this.view.addChild(sprite);
      }
      e.rect = rect;
      const sp = e.sprite;
      sp.position.set(
        Math.round(rect.x + (rect.w - sp.width) / 2),
        Math.round(rect.y + rect.h - sp.height - 4),
      );
      sp.visible = intersects(rect, view);
      if (sp.visible) sp.texture = this.tex.at(def.sprite, time + e.phase);
    }
    for (const [id, e] of this.entries) {
      if (seen.has(id)) continue;
      e.sprite.destroy();
      this.entries.delete(id);
    }

    // 並べきれない分は「×N」
    while (this.overflowTexts.length < layout.overflow.length) {
      const tx = label("", 16, 0xf2a33a);
      this.overflowTexts.push(tx);
      this.labels.addChild(tx);
    }
    this.overflowTexts.forEach((tx, i) => {
      const o = layout.overflow[i];
      tx.visible = !!o;
      if (!o) return;
      const text = t("map.overflow", { n: o.count });
      if (tx.text !== text) tx.text = text;
      tx.position.set(o.at.x + o.at.w - tx.width, o.at.y);
    });
  }
}
