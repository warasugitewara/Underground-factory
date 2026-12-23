// 層：層ごとの地面と、着いた層の広間・ベルト・いまの数字、まだ着いていない層の覆い。
import type { Container, Sprite, Text, Texture, TilingSprite } from "pixi.js";
import { t } from "../content/strings";
import type { Content, LayerDef } from "../content/types";
import type { LiveView } from "../core/live";
import { label, pixelTiles, place, rectSprite } from "./draw-helpers";
import { hallGraphics, lineMarkViews } from "./scene-hall";
import { LayerLiveView } from "./scene-live";
import {
  beltFrame,
  layerGeometry,
  OUTSIDE_X,
  OUTSIDE_Y,
  placeInView,
  PX,
  type BeltClock,
  type LayerGeometry,
} from "./scene-logic";
import type { SpriteTextures } from "./textures";
import { LAYER_H, NAME_Y, WORLD_W, type BeltReach, type Rect, type WorldLayout } from "./world";

/** 層の絵を入れる、地図の段（重なりの順は scene.ts）。 */
export interface LayerPlanes {
  back: Container;
  dug: Container;
  belts: Container;
  live: Container;
  dark: Container;
}

const DARK = 0x060504;
/** 最前線より下の暗がり。 */
const BELOW_FRONTIER = 0.65;
/**
 * まだ着いていない層の覆い。最前線より下の暗がりに重ねても岩の模様が見える濃さにする
 * （真っ黒の平らな帯に見えないように）。
 */
const LOCKED_VEIL = 0.45;
/** 「？？？ 50m」を見えている部分の端から離す幅（世界 px）。 */
const LABEL_MARGIN = 16;

/** 層の四角を、世界の右の外（と、いちばん下の層なら下の外）まで広げる。 */
function outside(r: Rect, bottom: boolean): Rect {
  return { x: r.x, y: r.y, w: r.w + OUTSIDE_X, h: r.h + (bottom ? OUTSIDE_Y : 0) };
}

type PlacedLayer = WorldLayout["layers"][number];

/** 1 つの層。地面はいつもあり、その上は open（着いた）か locked（まだ着いていない）のどちらか。 */
interface LayerView {
  ground: TilingSprite;
  open: OpenLayer | null;
  locked: LockedLayer | null;
}

export class Layers {
  private views: LayerView[] = [];
  /** 作ってある層の、着いたかどうかの並び（"1100…"）。 */
  private reached = "";
  /** 絵を合わせてある配置。 */
  private layout: WorldLayout | null = null;
  private drawnLive: LiveView | null = null;
  private readonly belowFrontier = rectSprite(DARK, BELOW_FRONTIER);

  constructor(
    private readonly c: Content,
    private readonly tex: SpriteTextures,
    private readonly planes: LayerPlanes,
  ) {
    planes.dark.addChild(this.belowFrontier);
  }

  /** visible：画面に見えている世界の四角（HUD に隠れた右端を除く）。 */
  update(layout: WorldLayout, clock: BeltClock, visible: Rect): void {
    if (layout !== this.layout) {
      this.layout = layout;
      this.fitTo(layout);
    }
    layout.layers.forEach((l, i) => {
      const { open, locked } = this.views[i]!;
      open?.runBelts(clock.distOf(l.id));
      locked?.keepInView(l.rect, visible);
    });
  }

  /** いまの数字（レートが変わったときだけ書き直す。同じ live なら何もしない）。 */
  setLive(live: LiveView): void {
    if (live === this.drawnLive) return;
    this.drawnLive = live;
    for (const { open } of this.views) open?.setLive(live);
  }

  /** 通しテスト用：いちばん上の、数字を出している層の採掘の行（無ければ null）。 */
  firstMineText(): string | null {
    for (const { open } of this.views) {
      const text = open?.mineText();
      if (text) return text;
    }
    return null;
  }

  /** 配置（深さか機械）が変わったとき。 */
  private fitTo(layout: WorldLayout): void {
    const reached = layout.layers.map((l) => (l.unlocked ? 1 : 0)).join("");
    if (reached !== this.reached) {
      this.reached = reached;
      this.rebuild(layout);
    }
    layout.layers.forEach((l, i) => this.views[i]!.open?.setReach(l.reach));
    // 最終層は深さとともに伸びる（その下の外も続ける）
    const last = layout.layers.at(-1);
    if (last) this.views.at(-1)!.ground.height = last.rect.h + OUTSIDE_Y;
    // 最前線（の岩の下端）より下はすべて暗く。広間も含む（機械とその品物だけは上に描く）
    const bottom = layout.digFace.y + layout.digFace.h;
    place(this.belowFrontier, {
      x: 0,
      y: bottom,
      w: WORLD_W + OUTSIDE_X,
      h: Math.max(0, layout.height - bottom) + OUTSIDE_Y,
    });
  }

  /** 着いた層が変わったときだけ、すべて作り直す。 */
  private rebuild(layout: WorldLayout): void {
    for (const { ground, open, locked } of this.views) {
      ground.destroy();
      open?.destroy();
      locked?.destroy();
    }
    this.views = layout.layers.map((l, i) => {
      // 地面は世界の右の外まで、いちばん下の層は世界の下の外まで続く
      const area = outside(l.rect, i === layout.layers.length - 1);
      const ground = pixelTiles(this.tex.groundOf(l.id), area);
      this.planes.back.addChild(ground);
      const def = this.c.layers[i]!;
      return l.unlocked
        ? { ground, open: new OpenLayer(def, l, this.tex, this.planes), locked: null }
        : { ground, open: null, locked: new LockedLayer(def, l.rect, area, this.planes.dark) };
    });
    this.drawnLive = null;
  }
}

/** 着いた層：広間と工程の見出し、ベルト、いまの数字。 */
class OpenLayer {
  /** 層の上端。 */
  private readonly top: number;
  /** 広間・層の名前・工程の見出し。 */
  private readonly hall: Container[];
  private readonly numbers: LayerLiveView;
  private belts: LayerBelts | null = null;
  /** いまのベルトの長さ（none ならベルトは無い）。 */
  private reach: BeltReach = "none";

  constructor(
    private readonly def: LayerDef,
    { rect, reach }: PlacedLayer,
    private readonly tex: SpriteTextures,
    private readonly planes: LayerPlanes,
  ) {
    this.top = rect.y;
    const geo = layerGeometry(this.top);
    const hall = hallGraphics(geo, def.colorAlt);
    const name = label(
      t("map.layerLabel", { name: t(def.nameKey), depth: def.startDepth }),
      14,
      0xefe6d8,
    );
    // 広間の左上（工程の見出しの上の行）
    name.position.set(geo.hall.x + 8, this.top + NAME_Y);
    this.hall = [hall, name, ...lineMarkViews(this.top)];
    planes.dug.addChild(...this.hall);
    this.numbers = new LayerLiveView(this.top, name);
    planes.live.addChild(this.numbers.view);
    this.setReach(reach);
  }

  /** 機械が変わってベルトの長さが変わったときだけ、ベルトを作り直す（P4：毎フレームではない）。 */
  setReach(reach: BeltReach): void {
    if (reach === this.reach) return;
    this.reach = reach;
    this.belts?.destroy();
    this.belts =
      reach === "none"
        ? null
        : new LayerBelts(layerGeometry(this.top, reach), this.tex.anim("belt"), this.planes.belts);
  }

  runBelts(dist: number): void {
    this.belts?.run(dist);
  }
  setLive(live: LiveView): void {
    this.numbers.set(live.layers.get(this.def.id), live.power);
  }
  mineText(): string | null {
    return this.numbers.mineText();
  }

  destroy(): void {
    for (const v of this.hall) v.destroy();
    this.numbers.destroy();
    this.belts?.destroy();
  }
}

/** 層のベルト（行き・帰り、精錬の無い層は折り返しも）。 */
class LayerBelts {
  private readonly turn: TilingSprite | null = null;
  private readonly inn: TilingSprite;
  private readonly out: TilingSprite;

  constructor(
    { laneIn, laneOut, turn }: LayerGeometry,
    private readonly frames: Texture[],
    view: Container,
  ) {
    const belt = (x: number, y: number, length: number) =>
      view.addChild(pixelTiles(frames[0]!, { x, y, w: length, h: 16 * PX }));
    if (turn) {
      // 下向きのベルト：横向きのベルトを 90° 回す（模様の右が下）。行きと帰りのベルトの帯を覆う長さ
      this.turn = belt(turn.x + 8 * PX, turn.y0 - 4 * PX, turn.y1 - turn.y0 + 9 * PX);
      this.turn.rotation = Math.PI / 2;
    }
    this.inn = belt(laneIn.x0 - 16, laneIn.y - 8 * PX, laneIn.x1 - laneIn.x0 + 32);
    this.out = belt(laneOut.x0, laneOut.y - 8 * PX, laneOut.x1 - laneOut.x0 + 16);
  }

  /** ベルトは流れの速さで進む（流れていなければ止まる）。dist：進んだ距離（BeltClock が品物と共有）。 */
  run(dist: number): void {
    const n = this.frames.length;
    const f = beltFrame(dist, n);
    this.inn.texture = this.frames[f]!;
    this.out.texture = this.frames[n - 1 - f]!;
    if (this.turn) this.turn.texture = this.frames[f]!;
  }

  destroy(): void {
    this.inn.destroy();
    this.out.destroy();
    this.turn?.destroy();
  }
}

/** まだ着いていない層：地面の覆いと「？？？ 50m」。 */
class LockedLayer {
  private readonly veil: Sprite;
  private readonly text: Text;
  /** 文字の場所（層の上のほうの真ん中）。 */
  private readonly home: { x: number; y: number };

  constructor(def: LayerDef, rect: Rect, area: Rect, dark: Container) {
    this.veil = rectSprite(DARK, LOCKED_VEIL);
    place(this.veil, area);
    this.text = label(t("map.unknownLayer", { depth: def.startDepth }), 28, 0xb4a792);
    this.text.anchor.set(0.5);
    this.home = { x: WORLD_W / 2, y: rect.y + Math.min(rect.h, LAYER_H) / 2 };
    dark.addChild(this.veil, this.text);
  }

  /** 文字を、層（rect）の見えている部分の中へ（スマホの狭い画面で、端に 1 文字だけ出ないように）。 */
  keepInView(rect: Rect, visible: Rect): void {
    const size = { w: this.text.width, h: this.text.height };
    const p = placeInView(this.home, size, rect, visible, LABEL_MARGIN);
    this.text.position.set(Math.round(p.x), Math.round(p.y));
  }

  destroy(): void {
    this.veil.destroy();
    this.text.destroy();
  }
}
