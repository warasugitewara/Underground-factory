// 機械：1 台ずつスプライトを持ち、コマ送りする。画面外は visible=false（カリング）。
import { Container, Graphics, type Sprite, type Text } from "pixi.js";
import { slotSpriteName } from "../art/registry";
import { byId } from "../content";
import { t } from "../content/strings";
import type { Content } from "../content/types";
import { animKey, type LiveView } from "../core/live";
import { tierOf, type Tier } from "../core/tier";
import type { GameState, MachineInstance } from "../core/types";
import { label, pixelSprite } from "./draw-helpers";
import { intersects, PX } from "./scene-logic";
import type { SpriteTextures } from "./textures";
import type { Rect, WorldLayout } from "./world";

interface Entry {
  sprite: Sprite;
  name: string;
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
  private overflowTexts: Text[] = [];
  /** 説明を出している機械の枠。 */
  private focusFrame = new Graphics();
  private focusId: number | null = null;
  private cells = new Map<string, Cell>();
  private live: LiveView | null = null;

  constructor(
    private c: Content,
    private tex: SpriteTextures,
  ) {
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

  /** dt：前のフレームからの秒。 */
  update(s: GameState, layout: WorldLayout, view: Rect, dt: number): void {
    const seen = new Set<number>();
    for (const m of s.machines) {
      const rect = layout.slots.get(m.id);
      if (!rect) continue; // 並べきれない分（「×N」）
      const def = byId(this.c.machines, m.type);
      if (!def) continue;
      seen.add(m.id);
      const e = this.entryOf(m, slotSpriteName(def.sprite)); // スロットは常に 16x16 を 2 倍
      const parent = m.layer === "frontier" ? this.frontier : this.view;
      if (e.sprite.parent !== parent) parent.addChild(e.sprite);
      stand(e, rect);
      this.animate(e, dt, intersects(rect, view));
    }
    this.discardUnseen(seen);
    this.drawFocus(layout);
    this.drawOverflow(layout.overflow);
  }

  /** 機械 m の絵。はじめての機械か、同じ id で絵が変わったら（はじめから・読み込み）作る。 */
  private entryOf(m: MachineInstance, name: string): Entry {
    const old = this.entries.get(m.id);
    if (old?.name === name) return old;
    if (old) discard(old);
    const sprite = pixelSprite(this.tex.first(name));
    const badge = this.badgeOf(tierOf(m));
    const phase = (m.id * 0.37) % 1;
    const e = { sprite, name, phase, clock: 0, cell: this.cellOf(m.layer, m.type), badge };
    this.entries.set(m.id, e);
    return e;
  }

  /** まとめた機械（改良型・上位型）の印。 */
  private badgeOf(tier: Tier): Sprite | null {
    if (tier === 1) return null;
    const badge = pixelSprite(this.tex.first(`tier-${tier}`));
    this.badges.addChild(badge);
    return badge;
  }

  /** 機械のコマは、その機械の工程のいまの速さで進む（画面の外でも時計は進める）。 */
  private animate(e: Entry, dt: number, inView: boolean): void {
    e.clock += dt * e.cell.rate;
    e.sprite.visible = inView;
    if (inView) e.sprite.texture = this.tex.at(e.name, e.clock + e.phase);
    if (e.badge) e.badge.visible = inView;
  }

  /** 無くなった機械の絵を捨てる。 */
  private discardUnseen(seen: ReadonlySet<number>): void {
    for (const [id, e] of this.entries) {
      if (seen.has(id)) continue;
      discard(e);
      this.entries.delete(id);
    }
  }

  private drawFocus(layout: WorldLayout): void {
    const g = this.focusFrame.clear();
    const focus = this.focusId === null ? undefined : layout.slots.get(this.focusId);
    if (!focus) return;
    g.rect(focus.x + 1, focus.y + 1, focus.w - 2, focus.h - 2).stroke({
      width: 2,
      color: 0xffd98a,
      alpha: 0.85,
    });
  }

  /** 並べきれない分は「×N」。 */
  private drawOverflow(overflow: WorldLayout["overflow"]): void {
    while (this.overflowTexts.length < overflow.length) {
      const tx = label("", 16, 0xf2a33a);
      this.overflowTexts.push(tx);
      this.labels.addChild(tx);
    }
    this.overflowTexts.forEach((tx, i) => {
      const o = overflow[i];
      tx.visible = !!o;
      if (!o) return;
      const text = t("map.overflow", { n: o.count });
      if (tx.text !== text) tx.text = text;
      tx.position.set(o.align === "start" ? o.at.x : o.at.x + o.at.w - tx.width, o.at.y);
    });
  }
}

/** スロットの下端に立たせる（地上では地面の上）。印は機械の右上の角に少し掛けて重ねる。 */
function stand({ sprite, badge }: Entry, slot: Rect): void {
  sprite.position.set(
    Math.round(slot.x + (slot.w - sprite.width) / 2),
    Math.round(slot.y + slot.h - sprite.height),
  );
  badge?.position.set(sprite.x + sprite.width - badge.width + 2 * PX, sprite.y - PX);
}

function discard({ sprite, badge }: Entry): void {
  sprite.destroy();
  badge?.destroy();
}
