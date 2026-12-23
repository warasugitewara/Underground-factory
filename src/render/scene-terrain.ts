// 地形：空・層・縦穴・掘削の最前線・地上をまとめ、それぞれを地図のどの段に描くかを決める。
import { Container } from "pixi.js";
import type { Content } from "../content/types";
import { skyAt } from "../core/daytime";
import type { LiveView } from "../core/live";
import { DigFace } from "./scene-dig-face";
import { Layers, type LayerPlanes } from "./scene-layers";
import type { BeltClock } from "./scene-logic";
import { Shaft } from "./scene-shaft";
import { Sky } from "./scene-sky";
import { Surface } from "./scene-surface";
import type { SpriteTextures } from "./textures";
import type { Rect, WorldLayout } from "./world";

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
  private readonly ground: Surface;

  constructor(c: Content, tex: SpriteTextures) {
    this.layers = new Layers(c, tex, this);
    this.sky = new Sky(this.back);
    this.digFace = new DigFace(tex, this.face);
    this.shaft = new Shaft(this.dug, this.chamberView);
    this.ground = new Surface(tex, this.surface);
    this.people = this.ground.people;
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
    this.ground.setWorkshop(level, crafting);
  }

  /** 工場都市の完成した段階の数（Ruling AW）。地上に建物を出す。見せている数を返す。 */
  setCity(built: number): number {
    return this.ground.setCity(built);
  }

  /**
   * 地上の時刻（0..24 の小数、core/daytime.ts）。空の濃さ・やぐらの灯り・太陽と月・星に反映する。
   * 毎フレーム呼んでよい（濃さと位置を変えるだけ）。
   */
  setDaytime(hours: number): void {
    const light = skyAt(hours);
    this.sky.setLight(light);
    this.ground.setDaytime(hours, light);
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

  /** visible：画面に見えている世界の四角（HUD に隠れた右端を除く）。 */
  update(layout: WorldLayout, time: number, clock: BeltClock, visible: Rect): void {
    this.layers.update(layout, clock, visible);
    this.shaft.update(layout.digFace, layout.digChamber);
    this.digFace.update(layout.digFace, time, this.still);
    this.ground.update(time, clock, this.still, visible);
  }
}
