// 機械：1 台ずつスプライトを持ち、コマ送りする。画面外は visible=false（カリング）。
import { Container, Graphics, Sprite, type Text } from "pixi.js";
import { slotSpriteName } from "../art/registry";
import { t } from "../content/strings";
import type { Content, MachineDef } from "../content/types";
import { tierOf } from "../core/tier";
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
  /** まとめた機械（改良型・上位型）の印。 */
  badge: Sprite | null;
}

export class Machines {
  readonly view = new Container();
  readonly labels = new Container();
  private entries = new Map<number, Entry>();
  /** まとめた機械の印（機械と流れる品物の上に描く）。 */
  private badges = new Container();
  private defs: Map<string, MachineDef>;
  private overflowTexts: Text[] = [];
  /** 説明を出している機械の枠。 */
  private focusFrame = new Graphics();
  private focusId: number | null = null;

  constructor(
    c: Content,
    private tex: SpriteTextures,
  ) {
    this.defs = new Map(c.machines.map((m) => [m.id, m]));
    this.labels.addChild(this.badges, this.focusFrame);
  }

  /** 説明を出している機械（null で枠を消す）。 */
  setFocus(id: number | null): void {
    this.focusId = id;
  }

  update(s: GameState, layout: WorldLayout, view: Rect, time: number): void {
    const seen = new Set<number>();
    for (const m of s.machines) {
      const rect = layout.slots.get(m.id);
      const def = this.defs.get(m.type);
      if (!rect || !def) continue;
      seen.add(m.id);
      let e = this.entries.get(m.id);
      const name = slotSpriteName(def.sprite); // スロットは常に 16x16 を 2 倍
      if (!e || e.name !== name) {
        e?.sprite.destroy();
        e?.badge?.destroy();
        const sprite = new Sprite(this.tex.first(name));
        sprite.scale.set(PX);
        const tier = tierOf(m);
        let badge: Sprite | null = null;
        if (tier > 1) {
          badge = new Sprite(this.tex.first(`tier-${tier}`));
          badge.scale.set(PX);
          this.badges.addChild(badge);
        }
        e = { sprite, name, rect, phase: (m.id * 0.37) % 1, badge };
        this.entries.set(m.id, e);
        this.view.addChild(sprite);
      }
      e.rect = rect;
      const sp = e.sprite;
      // スロットの下端に立たせる（地上では地面の上）
      sp.position.set(
        Math.round(rect.x + (rect.w - sp.width) / 2),
        Math.round(rect.y + rect.h - sp.height),
      );
      sp.visible = intersects(rect, view);
      if (sp.visible) sp.texture = this.tex.at(name, time + e.phase);
      if (e.badge) {
        // 機械の右上の角に少し掛けて重ねる（スロットの中に収まる）
        e.badge.position.set(sp.x + sp.width - e.badge.width + 2 * PX, sp.y - PX);
        e.badge.visible = sp.visible;
      }
    }
    for (const [id, e] of this.entries) {
      if (seen.has(id)) continue;
      e.sprite.destroy();
      e.badge?.destroy();
      this.entries.delete(id);
    }

    const focus = this.focusId === null ? undefined : layout.slots.get(this.focusId);
    const fg = this.focusFrame.clear();
    if (focus) {
      fg.rect(focus.x + 1, focus.y + 1, focus.w - 2, focus.h - 2).stroke({
        width: 2,
        color: 0xffd98a,
        alpha: 0.85,
      });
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
