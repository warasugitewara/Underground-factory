// 地形：空と地上、層ごとの地面、掘り抜いた広間・横穴・縦穴、ベルト、未到達の暗がり、掘削の最前線。
import {
  BufferImageSource,
  Container,
  Graphics,
  Sprite,
  Text,
  Texture,
  TilingSprite,
} from "pixi.js";
import { t } from "../content/strings";
import type { Content } from "../content/types";
import { skyAt } from "../core/daytime";
import type { LiveView } from "../core/live";
import { LayerLiveView } from "./scene-live";
import {
  PX,
  beltFrame,
  layerGeometry,
  lineMarks,
  pickFrame,
  placeInView,
  type BeltClock,
  type LayerGeometry,
} from "./scene-logic";
import { SurfaceLife } from "./scene-surface";
import type { SpriteTextures } from "./textures";
import {
  FACE_H,
  FACE_W,
  GROUND_Y,
  NAME_Y,
  SHAFT_X,
  SURFACE_H,
  SURFACE_SPOTS,
  WORLD_W,
  ZONES,
  type BeltReach,
  type Rect,
  type WorldLayout,
} from "./world";

export const FONT = '"DotGothic16", monospace';
/**
 * 世界の四角の外も、景色を続けて描く幅（世界 px）。右は縮小したときやショップの下、上下は世界より
 * 背の高い画面で見える：空は空、地上は地面、地下はその深さの岩（暗がりもそのまま）が続く。
 * 左は見えない（カメラは世界の左端を画面の左端より右へ出さない）。
 */
export const OUTSIDE_X = 8192;
export const OUTSIDE_Y = 2048;
/** 世界の外の空の星の繰り返し（テクスチャのドット数。1 ドット＝世界の 2px）。 */
const STAR_TILE = { w: 256, h: 64 } as const;
/** 星が出る高さの下限（地平線の少し上まで）。 */
const STAR_BOTTOM = GROUND_Y - 40;
const SHAFT_W = 64;
const SHAFT_LEFT = SHAFT_X - SHAFT_W / 2;
/** 地上ベルト：縦穴の脇から固定の出荷所まで。 */
export const SURFACE_BELT = { x0: SHAFT_X + 32, x1: SURFACE_SPOTS.depot.x + 24 };
/** 工程の見出しと矢印の色（流れの工程は琥珀、電力は青緑）。 */
const LINE_COLOR = 0xffd98a;
const POWER_COLOR = 0x8fe3dc;
const OUTLINE = 0x120e09;

/** 右向きの矢印のドット（中心からのドット単位の x, y, w, h）：軸と、7・5・3・1 段の先。 */
const ARROW_RIGHT: ReadonlyArray<readonly [number, number, number, number]> = [
  [-5, -1, 6, 2],
  [1, -4, 1, 8],
  [2, -3, 1, 6],
  [3, -2, 1, 4],
  [4, -1, 1, 2],
];
/** ドットの矢印（PX 倍、1 ドットの影付き）。(cx, cy) が中心。 */
export function drawArrow(
  g: Graphics,
  cx: number,
  cy: number,
  dir: "right" | "up",
  color: number,
): void {
  // 上向きは右向きを 90° 回す：(x, y) → (y, −x)
  const cells = ARROW_RIGHT.map(([x, y, w, h]) =>
    dir === "right" ? ([x, y, w, h] as const) : ([y, -(x + w), h, w] as const),
  );
  for (const [ox, fill] of [
    [PX, OUTLINE],
    [0, color],
  ] as const) {
    for (const [x, y, w, h] of cells) {
      g.rect(cx + x * PX + ox, cy + y * PX + ox, w * PX, h * PX).fill(fill);
    }
  }
}

export function shade(rgb: number, f: number): number {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return (ch((rgb >> 16) & 255) << 16) | (ch((rgb >> 8) & 255) << 8) | ch(rgb & 255);
}

/**
 * まだ届いていない層の覆い。最前線より下の暗がり（0.65）に重ねても岩の模様が見える濃さにする
 * （真っ黒の平らな帯に見えないように）。
 */
const LOCKED_VEIL = 0.45;
/** 「？？？ 50m」を見えている部分の端から離す幅（世界 px）。 */
const LABEL_MARGIN = 16;

/** 層の四角を、世界の右の外（と、いちばん下の層なら下の外）まで広げる。 */
function outside(r: Rect, bottom: boolean): Rect {
  return { x: r.x, y: r.y, w: r.w + OUTSIDE_X, h: r.h + (bottom ? OUTSIDE_Y : 0) };
}

/** 世界の外の空に繰り返す星（決まった位置。1 ドット＝世界の 2px）。 */
function starTexture(): Texture {
  const { w, h } = STAR_TILE;
  const px = new Uint8Array(w * h * 4);
  // 世界の中の空と同じくらいの密度（70 個 / 896×140）
  const count = Math.round((70 * (w * PX * h * PX)) / (WORLD_W * STAR_BOTTOM));
  let seed = 54321;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) {
    const o = (Math.floor(rnd() * h) * w + Math.floor(rnd() * w)) * 4;
    px.set([0xef, 0xe6, 0xd8, Math.round(255 * (0.25 + rnd() * 0.5))], o);
  }
  const source = new BufferImageSource({ resource: px, width: w, height: h, scaleMode: "nearest" });
  return new Texture({ source });
}

/** 昼の空の色（上から 6 段。夜の空と同じ段の分け方）。土の茶色に合うよう、少しくすんだ青。 */
const DAY_BANDS = [0x3f6d99, 0x4a79a3, 0x5786ad, 0x6693b5, 0x78a0ba, 0x8cabbb] as const;
/** 朝焼け・夕焼けの空（上は紫、地平線は橙）。 */
const GLOW_BANDS = [0x2e2c4c, 0x45355a, 0x6a4160, 0x96505c, 0xc0684f, 0xdc8a52] as const;
/** 朝焼け・夕焼けをいちばん濃くしたときの濃さ（下の空が少し透ける）。 */
const GLOW_MAX = 0.85;

/** 空の段（地平線まで）。いちばん上の色は世界の上の外まで続ける。 */
function skyBands(bands: readonly number[], fullW: number): Graphics {
  const g = new Graphics();
  const bh = Math.ceil(GROUND_Y / bands.length);
  g.rect(0, -OUTSIDE_Y, fullW, OUTSIDE_Y).fill(bands[0]!);
  bands.forEach((col, i) => g.rect(0, i * bh, fullW, Math.min(bh, GROUND_Y - i * bh)).fill(col));
  g.alpha = 0;
  g.visible = false;
  return g;
}

/** 濃さを変える。ほぼ 0 なら描かない（重ねた大きな四角を描く手間を省く）。 */
function setAlpha(g: Graphics, a: number): void {
  g.alpha = a;
  g.visible = a > 0.004;
}

function rectSprite(color: number, alpha = 1): Sprite {
  const s = new Sprite(Texture.WHITE);
  s.tint = color;
  s.alpha = alpha;
  return s;
}
function place(s: Sprite | TilingSprite, r: Rect): void {
  s.position.set(r.x, r.y);
  s.width = r.w;
  s.height = r.h;
}
export function label(text: string, size: number, fill: number): Text {
  const tx = new Text({
    text,
    style: {
      fontFamily: FONT,
      fontSize: size,
      fill,
      stroke: { color: 0x120e09, width: 4 },
    },
  });
  tx.resolution = 2;
  return tx;
}

interface LayerParts {
  ground: TilingSprite;
  belts: { inn: TilingSprite; out: TilingSprite; turn: TilingSprite | null } | null;
  geo: LayerGeometry;
  /** 解放済みの層だけ：いまの数字。 */
  live: LayerLiveView | null;
  /** ベルトを作ったときの長さ（機械が変わって長さが変わったら作り直す）。 */
  reach: BeltReach;
}

export class Terrain {
  readonly back = new Container(); // 空・地面
  readonly dark = new Container(); // 未到達の暗がり
  readonly dug = new Container(); // 広間・横穴・縦穴・最前線の部屋
  readonly belts = new Container();
  /** いまの数字（工程の見出しの下・層の名前の横）。地図の「数値」で隠す。 */
  readonly live = new Container();
  readonly surface = new Container(); // 地上の建物
  readonly face = new Container(); // 掘削の最前線（クリック対象）
  /**
   * 最前線の部屋（縦穴の底）。層のベルトと品物より上に描く：深く掘って部屋が層の帰りのベルトの
   * 高さを通るとき、ベルトや品物が部屋と掘削機の間に挟まって見えないように（試遊の声）。
   */
  readonly chamberView = new Container();
  /** 地上の作業員（地上の機械・品物より前。scene.ts の並びを参照）。 */
  readonly people: Container;

  private layers: LayerParts[] = [];
  private reachedKey = "";
  private beltLayout: WorldLayout | null = null;
  private belowFrontier = rectSprite(0x060504, 0.65);
  private shaft = new Graphics();
  private chamber = new Graphics();
  private faceTiles: TilingSprite;
  private faceGlow = new Graphics();
  private pick: Sprite;
  private life: SurfaceLife;
  private strikeAt = Number.NEGATIVE_INFINITY;
  private lastTime = 0;
  /** 動きを減らす設定（つるはしは押したときだけ振る。地上の飾りの動きも止める）。 */
  still = false;
  private surfaceBelt: TilingSprite;
  private hover = false;
  private starTile: Texture | null = null;
  /** 昼の空・朝焼けと夕焼けの空（buildSky で作る）。 */
  private daySky!: Graphics;
  private glowSky!: Graphics;
  /** やぐらの明かりの光の輪。 */
  private lamp = new Graphics();
  /** まだ届いていない層の「？？？ 50m」。見えている部分の中に置き直す。 */
  private lockedLabels: Array<{ text: Text; home: { x: number; y: number }; layer: number }> = [];
  private drawnFaceY = Number.NaN;
  private drawnLive: LiveView | null = null;

  constructor(
    private c: Content,
    private tex: SpriteTextures,
  ) {
    this.buildSky();
    // 掘削面は 96x48 の絵を 2 倍で1枚（並べて繰り返さない）
    this.faceTiles = new TilingSprite({
      texture: tex.first("dig-face"),
      width: FACE_W,
      height: FACE_H,
      tileScale: { x: PX, y: PX },
    });
    this.pick = new Sprite(tex.first("dig-pick"));
    this.pick.scale.set(PX);
    this.face.addChild(this.faceTiles, this.faceGlow, this.pick);
    this.surfaceBelt = new TilingSprite({
      texture: tex.first("belt"),
      width: SURFACE_BELT.x1 - SURFACE_BELT.x0,
      height: 16 * PX,
      tileScale: { x: PX, y: PX },
    });
    this.surfaceBelt.position.set(SURFACE_BELT.x0, GROUND_Y - 16 * PX + 8);
    this.life = new SurfaceLife(tex);
    this.people = this.life.people;
    this.buildSurface();
    this.dug.addChild(this.shaft);
    this.chamberView.addChild(this.chamber);
  }

  setHover(h: boolean): void {
    this.hover = h;
  }

  /** 工房（I6）のレベルと、何か作っているか。地上の工房の建物と煙に使う。 */
  setWorkshop(level: number, crafting: boolean): void {
    this.life.setWorkshop(level, crafting);
  }

  /** 工場都市の完成した段階の数（Ruling AW）。地上に建物を出す。見せている数を返す。 */
  setCity(built: number): number {
    return this.life.setCity(built);
  }

  /** 掘った（クリック）：つるはしを岩に当てる。 */
  strike(): void {
    this.strikeAt = this.lastTime;
  }

  private buildSky(): void {
    const g = new Graphics();
    const bands = [0x111620, 0x141a25, 0x18202b, 0x1d2430, 0x232834, 0x2a2b33];
    const bh = Math.ceil(GROUND_Y / bands.length);
    const fullW = WORLD_W + OUTSIDE_X;
    // いちばん上の色は、世界の上の外まで続ける
    g.rect(0, -OUTSIDE_Y, fullW, OUTSIDE_Y).fill(bands[0]!);
    bands.forEach((col, i) => g.rect(0, i * bh, fullW, bh).fill(col));
    // 星（決まった位置）
    let s = 12345;
    const rnd = () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296;
    for (let i = 0; i < 70; i++) {
      const x = Math.floor(rnd() * WORLD_W);
      const y = Math.floor(rnd() * (GROUND_Y - 40));
      g.rect(x, y, 2, 2).fill({ color: 0xefe6d8, alpha: 0.25 + rnd() * 0.5 });
    }
    // 地上の地面（世界の右の外まで）
    g.rect(0, GROUND_Y, fullW, SURFACE_H - GROUND_Y).fill(0x3b2a1c);
    g.rect(0, GROUND_Y, fullW, 2).fill(0x8a6a44);
    this.back.addChild(g);
    // 世界の外の星：右の外（星の出る高さ）と、上の外
    this.starTile = starTexture();
    const stars = (x: number, y: number, w: number, h: number) => {
      const t = new TilingSprite({
        texture: this.starTile!,
        width: w,
        height: h,
        tileScale: { x: PX, y: PX },
      });
      t.position.set(x, y);
      this.back.addChild(t);
    };
    stars(WORLD_W, -OUTSIDE_Y, OUTSIDE_X, OUTSIDE_Y + STAR_BOTTOM);
    stars(0, -OUTSIDE_Y, WORLD_W, OUTSIDE_Y);
    // 昼の空と、朝焼け・夕焼けの空。夜の空（と星）の上に重ねて、濃さ（alpha）だけを毎フレーム変える
    // （描き直さない）。世界の外の空も同じ広さで覆う
    this.daySky = skyBands(DAY_BANDS, fullW);
    this.glowSky = skyBands(GLOW_BANDS, fullW);
    this.back.addChild(this.daySky, this.glowSky);
  }

  /**
   * 地上の時刻（0..24 の小数、core/daytime.ts）。空の濃さ・やぐらの灯り・太陽と月・星に反映する。
   * 毎フレーム呼んでよい（濃さと位置を変えるだけ）。
   */
  setDaytime(hours: number): void {
    const light = skyAt(hours);
    setAlpha(this.daySky, light.day);
    setAlpha(this.glowSky, light.glow * GLOW_MAX);
    this.lamp.alpha = 1 - 0.85 * light.day;
    this.life.setDaytime(hours, light);
  }

  private buildSurface(): void {
    // 縦穴のやぐら
    const hf = new Graphics();
    const top = GROUND_Y - 96;
    hf.rect(SHAFT_LEFT - 6, top + 8, 8, GROUND_Y - top - 8).fill(0x8a5a30);
    hf.rect(SHAFT_LEFT + SHAFT_W - 2, top + 8, 8, GROUND_Y - top - 8).fill(0x8a5a30);
    for (let y = top + 28; y < GROUND_Y - 8; y += 28) {
      hf.rect(SHAFT_LEFT - 6, y, SHAFT_W + 12, 4).fill(0x5a3a1e);
    }
    hf.rect(SHAFT_LEFT - 10, top, SHAFT_W + 20, 10).fill(0xb9814a);
    // 巻き上げ車輪の支えと綱（車輪そのものは SurfaceLife が回す）
    hf.rect(SHAFT_X - 2, top - 6, 4, 6).fill(0x5a3a1e);
    hf.rect(SHAFT_X - 1, top - 6, 2, GROUND_Y - top + 6).fill({ color: 0x120e09, alpha: 0.6 });
    // 小さな明かり
    hf.rect(SHAFT_LEFT + SHAFT_W + 6, top + 14, 6, 6).fill(0xffd98a);
    // 明かりの光の輪は夜だけ（昼は薄く）。setDaytime が濃さを変える
    this.lamp.circle(SHAFT_LEFT + SHAFT_W + 9, top + 17, 18).fill({ color: 0xf2a33a, alpha: 0.12 });

    // 星・車輪・旗 → やぐら → 固定の建物 → ベルト → 煙（作業員は people として地図のほぼいちばん上）
    this.surface.addChild(
      this.life.behind,
      hf,
      this.lamp,
      this.life.buildings,
      this.surfaceBelt,
      this.life.front,
    );
  }

  /** 到達した層が変わったときだけ作り直す部分。 */
  private rebuildLayers(layout: WorldLayout): void {
    for (const p of this.layers) {
      p.ground.destroy();
      p.live?.destroy();
    }
    this.layers = [];
    this.lockedLabels = [];
    // destroy() は親から外れるので、先に対象を別の配列へ取り出す
    const stale = [
      ...this.dark.children.filter((ch) => ch !== this.belowFrontier),
      ...this.dug.children.filter((ch) => ch !== this.shaft),
      ...this.belts.children,
    ];
    for (const ch of stale) ch.destroy();
    this.dark.addChild(this.belowFrontier);

    layout.layers.forEach((l, i) => {
      const def = this.c.layers[i]!;
      // 地面は世界の右の外まで、いちばん下の層は世界の下の外まで続く
      const ground = new TilingSprite({
        texture: this.tex.groundOf(l.id),
        width: l.rect.w + OUTSIDE_X,
        height: l.rect.h + (i === layout.layers.length - 1 ? OUTSIDE_Y : 0),
        tileScale: { x: PX, y: PX },
      });
      ground.position.set(l.rect.x, l.rect.y);
      this.back.addChild(ground);
      const geo = layerGeometry(l.rect.y, l.reach);

      if (!l.unlocked) {
        const veil = rectSprite(0x060504, LOCKED_VEIL);
        place(veil, outside(l.rect, i === layout.layers.length - 1));
        const tx = label(t("map.unknownLayer", { depth: def.startDepth }), 28, 0xb4a792);
        tx.anchor.set(0.5);
        const home = { x: WORLD_W / 2, y: l.rect.y + Math.min(l.rect.h, 384) / 2 };
        tx.position.set(home.x, home.y);
        this.lockedLabels.push({ text: tx, home, layer: i });
        this.dark.addChild(veil, tx);
        this.layers.push({ ground, belts: null, geo, live: null, reach: l.reach });
        return;
      }

      this.dug.addChild(this.hallGraphics(geo, def.colorAlt));
      const name = label(
        t("map.layerLabel", { name: t(def.nameKey), depth: def.startDepth }),
        14,
        0xefe6d8,
      );
      // 広間の左上（工程の見出しの上の行）
      name.position.set(geo.hall.x + 8, l.rect.y + NAME_Y);
      this.dug.addChild(name);
      this.dug.addChild(...this.lineMarkViews(l.rect.y));

      const live = new LayerLiveView(l.rect.y, name);
      this.live.addChild(live.view);
      this.layers.push({ ground, belts: this.buildBelts(geo), geo, live, reach: l.reach });
    });
    this.drawnLive = null;
  }

  /** 層のベルト（行き・帰り、精錬の無い層は折り返しも）。流れの機械が無い層は無し。 */
  private buildBelts(geo: LayerGeometry): LayerParts["belts"] {
    if (geo.reach === "none") return null;
    const belt = (x0: number, x1: number, y: number) => {
      const b = new TilingSprite({
        texture: this.tex.first("belt"),
        width: Math.abs(x1 - x0),
        height: 16 * PX,
        tileScale: { x: PX, y: PX },
      });
      b.position.set(Math.min(x0, x1), y - 8 * PX);
      this.belts.addChild(b);
      return b;
    };
    let turn: TilingSprite | null = null;
    if (geo.turn) {
      // 下向きのベルト：横向きのベルトを 90° 回す（模様の右が下）。行きと帰りのベルトの帯を覆う長さ
      const { x, y0, y1 } = geo.turn;
      turn = belt(0, y1 - y0 + 9 * PX, 0);
      turn.rotation = Math.PI / 2;
      turn.position.set(x + 8 * PX, y0 - 4 * PX);
    }
    const inn = belt(geo.laneIn.x0 - 16, geo.laneIn.x1 + 16, geo.laneIn.y);
    const out = belt(geo.laneOut.x0, geo.laneOut.x1 + 16, geo.laneOut.y);
    return { inn, out, turn };
  }

  /** 機械が変わってベルトの長さが変わった層だけ、ベルトを作り直す（P4：毎フレームではない）。 */
  private refreshBelts(layout: WorldLayout): void {
    layout.layers.forEach((l, i) => {
      const p = this.layers[i];
      if (!p || !l.unlocked || p.reach === l.reach) return;
      if (p.belts) {
        p.belts.inn.destroy();
        p.belts.out.destroy();
        p.belts.turn?.destroy();
      }
      p.reach = l.reach;
      p.geo = layerGeometry(l.rect.y, l.reach);
      p.belts = this.buildBelts(p.geo);
    });
  }

  /** 地図の「数値」：いまの数字を出すか（機械の動く速さ・ベルトの速さはいつも本当の流れ）。 */
  setNumbers(show: boolean): void {
    this.live.visible = show;
  }

  /** いまの数字（レートが変わったときだけ呼ぶ。同じ live なら何もしない）。 */
  setLive(live: LiveView): void {
    if (live === this.drawnLive) return;
    this.drawnLive = live;
    this.layers.forEach((p, i) => {
      const id = this.c.layers[i]?.id;
      if (p.live && id) p.live.set(live.layers.get(id), live.power);
    });
  }

  /** 通しテスト用：いちばん上の、数字を出している層の採掘の行（隠していれば null）。 */
  firstMineText(): string | null {
    if (!this.live.visible) return null;
    for (const p of this.layers) {
      const text = p.live?.mineText();
      if (text) return text;
    }
    return null;
  }

  /** 工程の見出し（採掘 → 運搬 → 精錬、電力）と、縦穴の脇の「↑出荷へ」。 */
  private lineMarkViews(top: number): Array<Graphics | Text> {
    const m = lineMarks(top);
    const g = new Graphics();
    const out: Array<Graphics | Text> = [g];
    for (const h of m.headers) {
      const tx = label(t(`stage.${h.stage}`), 14, h.stage === "power" ? POWER_COLOR : LINE_COLOR);
      tx.anchor.set(0.5);
      tx.position.set(h.x, h.y);
      out.push(tx);
    }
    for (const a of m.arrows) drawArrow(g, a.x, a.y, "right", LINE_COLOR);
    const ship = label(t("map.toShip"), 13, LINE_COLOR);
    ship.anchor.set(0, 0.5);
    // 矢印（幅 10 ドット）＋すき間＋文字を、まとめて toShip の中心に
    const total = 10 * PX + 4 + ship.width;
    const x0 = Math.round(m.toShip.x - total / 2);
    drawArrow(g, x0 + 5 * PX, m.toShip.y, "up", LINE_COLOR);
    ship.position.set(x0 + 10 * PX + 4, m.toShip.y);
    out.push(ship);
    return out;
  }

  private hallGraphics(geo: LayerGeometry, colorAlt: number): Graphics {
    const g = new Graphics();
    const inside = shade(colorAlt, 0.55);
    const { hall, tunnel } = geo;
    g.rect(tunnel.x, tunnel.y, tunnel.w + 8, tunnel.h).fill(inside);
    g.rect(hall.x, hall.y, hall.w, hall.h).fill(inside);
    // 奥の壁の陰影
    g.rect(hall.x, hall.y, hall.w, 10).fill({ color: 0x000000, alpha: 0.25 });
    g.rect(hall.x, hall.y + hall.h - 8, hall.w, 8).fill(shade(colorAlt, 0.3));
    g.rect(tunnel.x, tunnel.y + tunnel.h - 8, tunnel.w, 8).fill(shade(colorAlt, 0.3));
    // 支保工：広間の両端と、流れの工程と電力の境目（工程の間の矢印の場所は空けておく）
    const pillars = [
      hall.x + 2,
      Math.round((ZONES.smelt.x1 + ZONES.power.x0) / 2) - 4,
      hall.x + hall.w - 10,
    ];
    for (const x of pillars) {
      g.rect(x, hall.y, 8, hall.h - 8).fill(0x5a3a1e);
      g.rect(x + 1, hall.y, 2, hall.h - 8).fill(0x8a5a30);
    }
    g.rect(hall.x, hall.y, hall.w, 6).fill(0x5a3a1e);
    // 明かりは天井の梁に、工程の区画の上ごとに 1 つ
    for (const z of Object.values(ZONES)) {
      const x = Math.round((z.x0 + z.x1) / 2) - 3;
      g.circle(x + 3, hall.y + 10, 26).fill({ color: 0xf2a33a, alpha: 0.07 });
      g.rect(x, hall.y + 6, 6, 4).fill(0xffd98a);
    }
    return g;
  }

  /** 縦穴と最前線の部屋。岩の位置が変わったときだけ描き直す。 */
  private drawShaftAndChamber(face: Rect, room: Rect): void {
    // 縦穴：地上から、最前線の岩の上まで（縦穴の一番下が掘削の最前線）
    const shaftTop = GROUND_Y + 2;
    const shaftBottom = Math.max(shaftTop, face.y);
    const sg = this.shaft.clear();
    sg.rect(SHAFT_LEFT, shaftTop, SHAFT_W, shaftBottom - shaftTop).fill(0x0d0a07);
    sg.rect(SHAFT_LEFT, shaftTop, 4, shaftBottom - shaftTop).fill(0x2b241b);
    sg.rect(SHAFT_LEFT + SHAFT_W - 4, shaftTop, 4, shaftBottom - shaftTop).fill(0x2b241b);
    sg.rect(SHAFT_X - 10, shaftTop, 2, shaftBottom - shaftTop).fill(0x474a53);
    sg.rect(SHAFT_X + 8, shaftTop, 2, shaftBottom - shaftTop).fill(0x474a53);
    for (let y = shaftTop + 24; y < shaftBottom; y += 48) {
      sg.rect(SHAFT_LEFT + 4, y, SHAFT_W - 8, 3).fill(0x3a3127);
    }

    // 最前線の部屋（縦穴の底が広がったところ。掘削機が岩の上に立つ）
    const cg = this.chamber.clear();
    cg.rect(room.x, room.y, room.w, room.h).fill(0x1a140e);
    cg.rect(room.x, room.y, room.w, 6).fill(0x5a3a1e);
    cg.rect(room.x, room.y, 6, room.h).fill(0x2b241b);
    cg.rect(room.x + room.w - 6, room.y, 6, room.h).fill(0x2b241b);
    const lx = room.x + room.w - 24;
    cg.circle(lx + 3, room.y + 12, 30).fill({ color: 0xf2a33a, alpha: 0.1 });
    cg.rect(lx, room.y + 6, 6, 6).fill(0xffd98a);
  }

  /** visible：画面に見えている世界の四角（HUD に隠れた右端を除く）。 */
  update(layout: WorldLayout, time: number, clock: BeltClock, visible?: Rect): void {
    const key = layout.layers.map((l) => (l.unlocked ? 1 : 0)).join("");
    if (key !== this.reachedKey || this.layers.length !== layout.layers.length) {
      this.reachedKey = key;
      this.rebuildLayers(layout);
    }
    if (layout !== this.beltLayout) {
      this.beltLayout = layout;
      this.refreshBelts(layout);
    }
    // 「？？？ 50m」は層の見えている部分の中へ（スマホの狭い画面で、端に 1 文字だけ出ないように）
    for (const lb of this.lockedLabels) {
      const rect = layout.layers[lb.layer]?.rect;
      if (!rect) continue;
      const p = visible
        ? placeInView(lb.home, { w: lb.text.width, h: lb.text.height }, rect, visible, LABEL_MARGIN)
        : lb.home;
      lb.text.position.set(Math.round(p.x), Math.round(p.y));
    }
    // 最終層は深さとともに伸びる（その下の外も続ける）
    const last = layout.layers[layout.layers.length - 1];
    const lastParts = this.layers[this.layers.length - 1];
    if (last && lastParts) lastParts.ground.height = last.rect.h + OUTSIDE_Y;

    // 最前線（の岩の下端）より下はすべて暗く。広間も含む（機械とその品物だけは上に描く）
    const face = layout.digFace;
    const faceBottom = face.y + face.h;
    place(this.belowFrontier, {
      x: 0,
      y: faceBottom,
      w: WORLD_W + OUTSIDE_X,
      h: Math.max(0, layout.height - faceBottom) + OUTSIDE_Y,
    });

    if (face.y !== this.drawnFaceY) {
      this.drawnFaceY = face.y;
      this.drawShaftAndChamber(face, layout.digChamber);
    }

    // 掘削の最前線（ホバーで枠が光る）。鉱石の粒がきらめき、つるはしが時々振られる
    this.lastTime = time;
    place(this.faceTiles, face);
    this.faceTiles.texture = this.still
      ? this.tex.first("dig-face")
      : this.tex.at("dig-face", time);
    this.pick.texture = this.tex.anim("dig-pick")[pickFrame(time, this.strikeAt, this.still)]!;
    // 当たるこまで刃先が面の真ん中に来る位置（刃先は絵の (33, 35) あたり）
    this.pick.position.set(face.x + face.w / 2 - 34 * PX, face.y + face.h / 2 - 30 * PX);
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    const fg = this.faceGlow.clear();
    if (this.hover) {
      fg.rect(face.x + 2, face.y + 2, face.w - 4, face.h - 4).stroke({
        width: 4,
        color: 0xffd98a,
        alpha: 0.75 + 0.25 * pulse,
      });
      fg.rect(face.x, face.y, face.w, face.h).fill({ color: 0xf2a33a, alpha: 0.12 });
    } else {
      fg.rect(face.x + 1, face.y + 1, face.w - 2, face.h - 2).stroke({
        width: 2,
        color: 0xf2a33a,
        alpha: 0.25 + 0.25 * pulse,
      });
    }

    // ベルトは流れの速さで進む（流れていなければ止まる。進んだ距離は BeltClock が品物と共有）
    const frames = this.tex.anim("belt");
    const n = frames.length;
    this.layers.forEach((p, i) => {
      if (!p.belts) return;
      const f = beltFrame(clock.distOf(layout.layers[i]!.id), n);
      p.belts.inn.texture = frames[f]!;
      p.belts.out.texture = frames[n - 1 - f]!;
      if (p.belts.turn) p.belts.turn.texture = frames[f]!;
    });
    this.surfaceBelt.texture = frames[beltFrame(clock.surface, n)]!;
    this.life.update(time, clock, this.still, visible);
  }
}
