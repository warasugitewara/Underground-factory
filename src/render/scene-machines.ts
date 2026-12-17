// 機械：1 台ずつスプライトを持ち、コマ送りする。画面外は visible=false（カリング）。
import { Container, Graphics, Sprite, type Text } from "pixi.js";
import { slotSpriteName } from "../art/registry";
import { t } from "../content/strings";
import type { Content, MachineDef } from "../content/types";
import { animKey, type LiveView } from "../core/live";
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
  /** その機械のアニメの時計（秒。cell.rate の速さで進む）。 */
  clock: number;
  /** 同じ種類・同じ置き場の機械で共有する、いまの動く速さ。 */
  cell: Cell;
  /** まとめた機械（改良型・上位型）の印。 */
  badge: Sprite | null;
}

/** 種類×置き場の、いまの動く速さ（live.anim。レートが変わったときだけ書き換える）。 */
interface Cell {
  rate: number;
}

export class Machines {
  readonly view = new Container();
  /** 最前線の部屋の掘削機（部屋の絵の上・層のベルトと品物の上に描く。scene.ts の並びを参照）。 */
  readonly frontier = new Container();
  readonly labels = new Container();
  private entries = new Map<number, Entry>();
  /** まとめた機械の印（機械と流れる品物の上に描く）。 */
  private badges = new Container();
  private defs: Map<string, MachineDef>;
  private overflowTexts: Text[] = [];
  /** 説明を出している機械の枠。 */
  private focusFrame = new Graphics();
  private focusId: number | null = null;
  private cells = new Map<string, Cell>();
  private live: LiveView | null = null;

  constructor(
    c: Content,
    private tex: SpriteTextures,
  ) {
    this.defs = new Map(c.machines.map((m) => [m.id, m]));
    this.labels.addChild(this.badges, this.focusFrame);
  }

  /** いまの動く速さ（同じ live なら何もしない）。機械が増えたら、その種類の速さも入る。 */
  setLive(live: LiveView): void {
    if (live === this.live) return;
    this.live = live;
    for (const [k, cell] of this.cells) cell.rate = live.anim.get(k) ?? 1;
  }

  private cellOf(layer: string, type: string): Cell {
    const k = animKey(layer, type);
    let cell = this.cells.get(k);
    if (!cell) this.cells.set(k, (cell = { rate: this.live?.anim.get(k) ?? 1 }));
    return cell;
  }

  /** 説明を出している機械（null で枠を消す）。 */
  setFocus(id: number | null): void {
    this.focusId = id;
  }

  /** dt：前のフレームからの秒。機械のコマは、その機械の工程のいまの速さで進む。 */
  update(s: GameState, layout: WorldLayout, view: Rect, dt: number): void {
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
        const phase = (m.id * 0.37) % 1;
        e = { sprite, name, rect, phase, clock: 0, cell: this.cellOf(m.layer, m.type), badge };
        this.entries.set(m.id, e);
      }
      const parent = m.layer === "frontier" ? this.frontier : this.view;
      if (e.sprite.parent !== parent) parent.addChild(e.sprite);
      e.rect = rect;
      const sp = e.sprite;
      // スロットの下端に立たせる（地上では地面の上）
      sp.position.set(
        Math.round(rect.x + (rect.w - sp.width) / 2),
        Math.round(rect.y + rect.h - sp.height),
      );
      e.clock += dt * e.cell.rate;
      sp.visible = intersects(rect, view);
      if (sp.visible) sp.texture = this.tex.at(name, e.clock + e.phase);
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
      tx.position.set(o.align === "start" ? o.at.x : o.at.x + o.at.w - tx.width, o.at.y);
    });
  }
}
