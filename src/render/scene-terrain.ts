// 地形：空・層・縦穴・掘削の最前線・地上をまとめ、それぞれを地図のどの段に描くかを決める。
import { Container, Graphics, type TilingSprite } from "pixi.js";
import type { Content } from "../content/types";
import { skyAt } from "../core/daytime";
import type { LiveView } from "../core/live";
import { pixelTiles } from "./draw-helpers";
import { DigFace } from "./scene-dig-face";
import { Layers, type LayerPlanes } from "./scene-layers";
import { beltFrame, PX, SHAFT_LEFT, SHAFT_W, SURFACE_BELT, type BeltClock } from "./scene-logic";
import { Shaft } from "./scene-shaft";
import { Sky } from "./scene-sky";
import { SurfaceLife } from "./scene-surface";
import type { SpriteTextures } from "./textures";
import { GROUND_Y, SHAFT_X, type Rect, type WorldLayout } from "./world";

export class Terrain implements LayerPlanes {
  readonly back = new Container(); // 空・地面
  readonly dark = new Container(); // 未到達の暗がり
  readonly dug = new Container(); // 縦穴・広間・横穴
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
  /** 動きを減らす設定（つるはしは押したときだけ振る。地上の飾りの動きも止める）。 */
  still = false;

  private readonly layers: Layers;
  private readonly sky: Sky;
  private readonly digFace: DigFace;
  private readonly shaft: Shaft;
  private readonly surfaceBelt: TilingSprite;
  private readonly life: SurfaceLife;
  /** やぐらの明かりの光の輪。 */
  private readonly lamp = new Graphics();

  constructor(
    c: Content,
    private readonly tex: SpriteTextures,
  ) {
    this.layers = new Layers(c, tex, this);
    this.sky = new Sky(this.back);
    this.digFace = new DigFace(tex, this.face);
    this.shaft = new Shaft(this.dug, this.chamberView);
    this.surfaceBelt = pixelTiles(tex.first("belt"), {
      x: SURFACE_BELT.x0,
      y: GROUND_Y - 16 * PX + 8,
      w: SURFACE_BELT.x1 - SURFACE_BELT.x0,
      h: 16 * PX,
    });
    this.life = new SurfaceLife(tex);
    this.people = this.life.people;
    this.buildSurface();
  }

  setHover(h: boolean): void {
    this.digFace.setHover(h);
  }

  /** 掘った（クリック）：つるはしを岩に当てる。 */
  strike(): void {
    this.digFace.strike();
  }

  /** 工房（I6）のレベルと、何か作っているか。地上の工房の建物と煙に使う。 */
  setWorkshop(level: number, crafting: boolean): void {
    this.life.setWorkshop(level, crafting);
  }

  /** 工場都市の完成した段階の数（Ruling AW）。地上に建物を出す。見せている数を返す。 */
  setCity(built: number): number {
    return this.life.setCity(built);
  }

  /**
   * 地上の時刻（0..24 の小数、core/daytime.ts）。空の濃さ・やぐらの灯り・太陽と月・星に反映する。
   * 毎フレーム呼んでよい（濃さと位置を変えるだけ）。
   */
  setDaytime(hours: number): void {
    const light = skyAt(hours);
    this.sky.setLight(light);
    this.lamp.alpha = 1 - 0.85 * light.day;
    this.life.setDaytime(hours, light);
  }

  /** 地図の「数値」：いまの数字を出すか（機械の動く速さ・ベルトの速さはいつも本当の流れ）。 */
  setNumbers(show: boolean): void {
    this.live.visible = show;
  }

  /** いまの数字（同じ live なら何もしない）。 */
  setLive(live: LiveView): void {
    this.layers.setLive(live);
  }

  /** 通しテスト用：いちばん上の、数字を出している層の採掘の行（隠していれば null）。 */
  firstMineText(): string | null {
    return this.live.visible ? this.layers.firstMineText() : null;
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

  /** visible：画面に見えている世界の四角（HUD に隠れた右端を除く）。 */
  update(layout: WorldLayout, time: number, clock: BeltClock, visible: Rect): void {
    this.layers.update(layout, clock, visible);
    this.shaft.update(layout.digFace, layout.digChamber);
    this.digFace.update(layout.digFace, time, this.still);
    const belt = this.tex.anim("belt");
    this.surfaceBelt.texture = belt[beltFrame(clock.surface, belt.length)]!;
    this.life.update(time, clock, this.still, visible);
  }
}
