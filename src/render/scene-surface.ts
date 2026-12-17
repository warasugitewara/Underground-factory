// 地上の飾りの動き：やぐらの巻き上げ車輪・旗・本社と工房の煙・作業員・建物のこま送り・星のまたたき、
// 昼夜（core/daytime.ts）の太陽と月。
// ゲームの数字には関わらない飾り。数は決まっていて（スプライト 30 個ほど）、機械の台数では増えない。
// 地上が画面に見えていないときは何も更新しない。動きを減らす設定では、車輪（実際の流れの速さ）だけ動かす。
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { moonAt, sunAt, type Arc, type SkyLight } from "../core/daytime";
import { PX, beltFrame, type BeltClock } from "./scene-logic";
import {
  WORKSHOP_CHIMNEY,
  cityBuildings,
  puffAt,
  workerAt,
  workshopStage,
  type WorkerRoute,
} from "./surface-logic";
import type { SpriteTextures } from "./textures";
import {
  CITY_SPOTS,
  GROUND_Y,
  SHAFT_X,
  SURFACE_GRID,
  SURFACE_H,
  SURFACE_SPOTS,
  SURFACE_WORKSHOP,
  WORLD_W,
  type Rect,
} from "./world";

/** やぐらの上の横木の高さ（scene-terrain の buildSurface と同じ）。 */
export const HEADFRAME_TOP = GROUND_Y - 96;

/** 作業員の道：縦穴のやぐら → 出荷所（鉱石の袋）、出荷所 → 出荷の機械の列の先。 */
const ROUTES: readonly WorkerRoute[] = [
  { x0: SHAFT_X + 44, x1: SURFACE_SPOTS.depot.x - 4, speed: 16, pause: 0.9, phase: 0 },
  {
    x0: SURFACE_SPOTS.depot.x + SURFACE_SPOTS.depot.w,
    x1: SURFACE_GRID.ship.x + SURFACE_GRID.ship.cols * 48 - 24,
    speed: 22,
    pause: 1.2,
    phase: 5.5,
  },
];

const PUFFS = 4;
const PUFF_LIFE = 3.2;

interface Smoke {
  puffs: Sprite[];
  /** 0..1。出す量（流れていないと減る。工房は作っていないと 0）。 */
  amount: number;
  x: number;
  y: number;
}

/** 決まった位置の小さな星（またたくもの）。 */
const TWINKLE = 10;

/** 太陽と月の通り道：地平線の高さ（中心）と、真上に来たときにどれだけ上がるか。 */
const ARC_HORIZON = GROUND_Y - 20;
const ARC_RISE = GROUND_Y - 70;
/** 空を渡るものの位置（世界の左の外から右の外まで）。 */
export function arcPoint(a: Arc): { x: number; y: number } {
  return {
    x: Math.round(-16 + a.p * (WORLD_W + 32)),
    y: Math.round(ARC_HORIZON - a.alt * ARC_RISE),
  };
}

export class SurfaceLife {
  /** 建物より後ろ（星・車輪・旗）。 */
  readonly behind = new Container();
  /** 固定の建物（本社・出荷所・工房・猫小屋）。 */
  readonly buildings = new Container();
  /** 建物とベルトより前（煙）。 */
  readonly front = new Container();
  /**
   * 作業員。地上の機械と流れる品物よりも前に描く（scene.ts で地図のほぼいちばん上）。出荷の機械の
   * 前を歩くとき、体が機械に隠れて足だけが前に出て見えていた（試遊の声）。
   */
  readonly people = new Container();

  private wheel: Sprite;
  private flag: Sprite;
  private hq: Sprite;
  private depot: Sprite;
  private workshop: Sprite;
  /** 工場都市の建物（Ruling AW）。完成した段階まで見せる。 */
  private city: Sprite[];
  private cityShown = 0;
  private workers: Sprite[];
  private hqSmoke: Smoke;
  private shopSmoke: Smoke;
  private stars: Array<{ s: Sprite; speed: number; phase: number; base: number }> = [];
  /** 星の見え方（夜は 1、昼は 0）。 */
  private night = 1;
  private sun: Sprite;
  private moon: Sprite;
  private stage: 0 | 1 | 2 | 3 = 0;
  private crafting = false;
  /** 飾りの時計（動きを減らす設定では止まる）。 */
  private idle = 0;
  private lastTime = Number.NaN;
  private lastSurface = 0;
  private flowing = 0;

  constructor(private tex: SpriteTextures) {
    // 星：空の上のほうに、決まった位置で少しだけ
    let seed = 777;
    const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
    for (let i = 0; i < TWINKLE; i++) {
      const s = new Sprite(Texture.WHITE);
      s.tint = 0xefe6d8;
      s.width = 2;
      s.height = 2;
      s.position.set(Math.floor(rnd() * WORLD_W), Math.floor(rnd() * (GROUND_Y - 70)));
      const base = 0.3 + rnd() * 0.3;
      s.alpha = base;
      this.stars.push({ s, speed: 1.2 + rnd() * 2, phase: rnd() * 6.28, base });
      this.behind.addChild(s);
    }

    // 太陽と月（星より前、建物より後ろ）。setDaytime が動かす
    this.sun = this.sprite("sun");
    this.moon = this.sprite("moon");
    for (const sp of [this.sun, this.moon]) {
      sp.anchor.set(0.5);
      sp.visible = false;
    }
    this.behind.addChild(this.moon, this.sun);

    // 工場都市の建物（星より前、やぐらの旗と本社の列より後ろ）。完成するまで出さない
    this.city = CITY_SPOTS.map((at, i) => {
      const sp = this.sprite(`city-${i + 1}`);
      sp.position.set(at.x, GROUND_Y + 4 - sp.height);
      // 本社の列より奥に見えるよう、少しだけ暗く
      sp.tint = 0xd6cdbf;
      sp.visible = false;
      return sp;
    });
    this.behind.addChild(...this.city);

    // やぐらの巻き上げ車輪（地上へ上がる流れの速さで回る）と、横木の右端の旗
    this.wheel = this.sprite("headframe-wheel");
    this.wheel.anchor.set(0.5);
    this.wheel.position.set(SHAFT_X, HEADFRAME_TOP - 6);
    const pole = new Graphics();
    const poleX = SHAFT_X + 44;
    pole.rect(poleX, HEADFRAME_TOP - 30, 2, 30).fill(0x5a3a1e);
    pole.rect(poleX - 1, HEADFRAME_TOP - 32, 4, 3).fill(0xffd98a);
    this.flag = this.sprite("flag");
    this.flag.position.set(poleX + 2, HEADFRAME_TOP - 30);
    this.behind.addChild(pole, this.flag, this.wheel);

    // 固定の建物（ほかと同じ 2 倍）。工房は建てるまで出さない
    const building = (name: string, at: Rect) => {
      const sp = this.sprite(name);
      sp.position.set(at.x, at.y + at.h + 4 - sp.height);
      return sp;
    };
    this.hq = building("hq", SURFACE_SPOTS.hq);
    this.depot = building("ship-depot", SURFACE_SPOTS.depot);
    this.workshop = building("workshop-1", SURFACE_WORKSHOP);
    this.workshop.visible = false;
    const cat = building("cat-house", SURFACE_SPOTS.catHouse);
    this.buildings.addChild(this.hq, this.depot, this.workshop, cat);

    // 煙：本社の煙突、工房の煙突
    const top = SURFACE_SPOTS.hq.y + SURFACE_SPOTS.hq.h + 4 - 32 * PX;
    this.hqSmoke = this.smoke(SURFACE_SPOTS.hq.x + 26 * PX, top + 2 * PX, 0.6);
    this.shopSmoke = this.smoke(0, 0, 0);

    this.workers = ROUTES.map(() => {
      const w = this.sprite("worker");
      w.anchor.set(0.5, 1);
      return w;
    });
    this.people.addChild(...this.workers);
  }

  private sprite(name: string): Sprite {
    const s = new Sprite(this.tex.first(name));
    s.scale.set(PX);
    return s;
  }

  private smoke(x: number, y: number, amount: number): Smoke {
    const puffs: Sprite[] = [];
    for (let i = 0; i < PUFFS; i++) {
      const p = this.sprite("smoke");
      p.anchor.set(0.5);
      p.alpha = 0;
      puffs.push(p);
      this.front.addChild(p);
    }
    return { puffs, amount, x, y };
  }

  /** 工房のレベルと、何か作っているか（I6）。段階が変わったときだけ絵を差し替える。 */
  setWorkshop(level: number, crafting: boolean): void {
    this.crafting = crafting && level > 0;
    const stage = workshopStage(level);
    if (stage === this.stage) return;
    this.stage = stage;
    this.workshop.visible = stage > 0;
    if (stage === 0) return;
    const name = `workshop-${stage}`;
    this.workshop.texture = this.tex.first(name);
    const c = WORKSHOP_CHIMNEY[stage];
    this.shopSmoke.x = this.workshop.x + c.x * PX;
    this.shopSmoke.y = this.workshop.y + c.y * PX;
  }

  /** 地上の時刻（0..24）と空の明るさ。太陽と月を動かし、昼は星を消す。 */
  setDaytime(hours: number, light: SkyLight): void {
    this.night = 1 - light.day;
    const sun = sunAt(hours);
    this.sun.visible = sun.visible;
    if (sun.visible) {
      const p = arcPoint(sun);
      this.sun.position.set(p.x, p.y);
      // 低いところでは赤みを帯びる
      this.sun.tint = sun.alt < 0.3 ? 0xffb37a : 0xffffff;
    }
    const moon = moonAt(hours);
    this.moon.visible = moon.visible && this.night > 0.05;
    if (this.moon.visible) {
      const p = arcPoint(moon);
      this.moon.position.set(p.x, p.y);
      this.moon.alpha = this.night;
    }
  }

  /** 工場都市の完成した段階の数（Ruling AW）。完成した建物だけ見せる。見せている数を返す。 */
  setCity(built: number): number {
    const n = cityBuildings(built);
    if (n !== this.cityShown) {
      this.cityShown = n;
      this.city.forEach((sp, i) => (sp.visible = i < n));
    }
    return n;
  }

  /**
   * 毎フレーム。visible は画面に見えている世界の四角（地上が見えていなければ何もしない）。
   * still：動きを減らす設定。
   */
  update(time: number, clock: BeltClock, still: boolean, visible?: Rect): void {
    const dt = Number.isNaN(this.lastTime) ? 0 : Math.max(0, Math.min(0.1, time - this.lastTime));
    this.lastTime = time;
    const moved = clock.surface !== this.lastSurface;
    this.lastSurface = clock.surface;
    if (visible && visible.y > SURFACE_H) return;
    if (!still) this.idle += dt;
    const t = this.idle;

    // 車輪は実際の流れで回る（止まっていれば止まる）
    this.wheel.texture = this.tex.anim("headframe-wheel")[beltFrame(clock.surface, 4)]!;
    // 流れているあいだは本社の煙を多めに（ゆっくり切り替える）
    this.flowing += ((moved ? 1 : 0) - this.flowing) * Math.min(1, dt * 1.5);

    this.flag.texture = this.tex.at("flag", t);
    this.hq.texture = this.tex.at("hq", t);
    this.depot.texture = this.tex.at("ship-depot", t);
    if (this.stage > 0) this.workshop.texture = this.tex.at(`workshop-${this.stage}`, t);
    for (let i = 0; i < this.cityShown; i++)
      this.city[i]!.texture = this.tex.at(`city-${i + 1}`, t);

    const starsOut = this.night > 0.01;
    for (const st of this.stars) {
      st.s.visible = starsOut;
      if (!starsOut) continue;
      const a = still ? st.base : st.base + 0.3 * Math.sin(t * st.speed + st.phase);
      st.s.alpha = a * this.night;
    }

    this.hqSmoke.amount = 0.45 + 0.55 * this.flowing;
    this.shopSmoke.amount = this.stage > 0 && this.crafting ? 1 : 0;
    this.drawSmoke(this.hqSmoke, t, still, 0);
    this.drawSmoke(this.shopSmoke, t, still, 1.3);

    const frames = this.tex.anim("worker");
    ROUTES.forEach((r, i) => {
      const p = workerAt(r, t);
      const w = this.workers[i]!;
      w.texture = frames[(p.carry ? 2 : 0) + p.step]!;
      w.scale.x = p.right ? PX : -PX;
      w.position.set(Math.round(p.x), GROUND_Y + 2);
    });
  }

  private drawSmoke(sm: Smoke, t: number, still: boolean, offset: number): void {
    for (let k = 0; k < sm.puffs.length; k++) {
      const p = sm.puffs[k]!;
      if (still || sm.amount <= 0) {
        p.visible = false;
        continue;
      }
      const u = ((t + offset) / PUFF_LIFE + k / sm.puffs.length) % 1;
      const f = puffAt(u, k);
      p.visible = true;
      p.position.set(sm.x + f.dx, sm.y + f.dy);
      p.scale.set(PX * f.scale);
      p.alpha = f.alpha * sm.amount;
    }
  }
}
