// 地上：やぐら（巻き上げ車輪・旗・明かり）・建物・工場都市・出荷のベルト・煙・作業員。建物の後ろの空の
// 星・太陽・月は scene-sky.ts の SkyBodies。
// ゲームの数字には関わらない飾り。数は決まっていて（スプライト 30 個ほど）、機械の台数では増えない。
// 地上が画面に見えていないときは何も更新しない。動きを減らす設定では、車輪（実際の流れの速さ）だけ動かす。
import { Container, Graphics, type Sprite, type TilingSprite } from "pixi.js";
import type { SkyLight } from "../core/daytime";
import { pixelSprite, pixelTiles } from "./draw-helpers";
import { PX, SHAFT_LEFT, SHAFT_W, SURFACE_BELT, beltFrame, type BeltClock } from "./scene-logic";
import { SkyBodies } from "./scene-sky";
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
  type Rect,
} from "./world";

/** やぐらの上の横木の高さ。 */
const HEADFRAME_TOP = GROUND_Y - 96;
/** 旗ざお（横木の右端）の左端。 */
const FLAG_POLE_X = SHAFT_X + 44;
/** 本社の絵の煙突の先（絵の中の位置。工房は WORKSHOP_CHIMNEY）。 */
const HQ_CHIMNEY = { x: 26, y: 2 };

/** くり返し動く絵（旗と建物）と、そのアニメの名前。 */
interface Loop {
  readonly sprite: Sprite;
  name: string;
}

export class Surface {
  /**
   * 作業員。地上の機械と流れる品物よりも前に描く（scene.ts で地図のほぼいちばん上）。出荷の機械の
   * 前を歩くとき、体が機械に隠れて足だけが前に出て見えていた（試遊の声）。
   */
  readonly people = new Container();

  /** 地上のベルト（出荷所へ）。 */
  private readonly belt: TilingSprite;
  private readonly bodies: SkyBodies;
  private readonly wheel: Sprite;
  /** やぐらの明かりの光の輪。 */
  private readonly lamp: Graphics;
  /** 工場都市の建物（Ruling AW）。完成した段階まで見せる。 */
  private readonly city: readonly Loop[];
  /** 工房（I6）。建てるまで出さない。 */
  private readonly workshop: Loop;
  /** くり返し動く絵のすべて。見えているあいだだけこまを送る。 */
  private readonly loops: readonly Loop[];
  private readonly hqSmoke: Smoke;
  private readonly shopSmoke: Smoke;
  private readonly workers: Workers;

  private cityShown = 0;
  private stage: 0 | 1 | 2 | 3 = 0;
  private crafting = false;
  /** 飾りの時計（動きを減らす設定では止まる）。 */
  private idle = 0;
  private lastTime = Number.NaN;
  /** 前のフレームの、地上のベルトが進んだ距離。 */
  private lastDist = 0;
  /** 流れているか（0..1。ゆっくり切り替わる）。 */
  private flowing = 0;

  constructor(
    private readonly tex: SpriteTextures,
    view: Container,
  ) {
    this.belt = pixelTiles(tex.first("belt"), {
      x: SURFACE_BELT.x0,
      y: GROUND_Y - 16 * PX + 8,
      w: SURFACE_BELT.x1 - SURFACE_BELT.x0,
      h: 16 * PX,
    });

    // やぐらより後ろ：星・月・太陽 → 工場都市 → 旗・車輪
    const behind = new Container();
    this.bodies = new SkyBodies(tex, behind);
    this.city = CITY_SPOTS.map((at, i) => {
      const city = building(tex, `city-${i + 1}`, at);
      // 本社の列より奥に見えるよう、少しだけ暗く
      city.sprite.tint = 0xd6cdbf;
      city.sprite.visible = false;
      return city;
    });
    this.wheel = pixelSprite(tex.first("headframe-wheel"), 0.5);
    this.wheel.position.set(SHAFT_X, HEADFRAME_TOP - 6);
    const flag: Loop = { sprite: pixelSprite(tex.first("flag")), name: "flag" };
    flag.sprite.position.set(FLAG_POLE_X + 2, HEADFRAME_TOP - 30);
    behind.addChild(...this.city.map((b) => b.sprite), flagPole(), flag.sprite, this.wheel);

    // 固定の建物
    const hq = building(tex, "hq", SURFACE_SPOTS.hq);
    const depot = building(tex, "ship-depot", SURFACE_SPOTS.depot);
    this.workshop = building(tex, "workshop-1", SURFACE_WORKSHOP);
    this.workshop.sprite.visible = false;
    const catHouse = building(tex, "cat-house", SURFACE_SPOTS.catHouse);
    const buildings = new Container();
    buildings.addChild(hq.sprite, depot.sprite, this.workshop.sprite, catHouse.sprite);
    this.loops = [...this.city, flag, hq, depot, this.workshop];

    const smoke = new Container();
    this.hqSmoke = new Smoke(tex, smoke, 0);
    this.hqSmoke.moveTo(hq.sprite, HQ_CHIMNEY);
    this.shopSmoke = new Smoke(tex, smoke, 1.3);

    this.workers = new Workers(tex, this.people);

    this.lamp = lampGlow();
    view.addChild(behind, headframe(), this.lamp, buildings, this.belt, smoke);
  }

  /** 工房のレベルと、何か作っているか（I6）。段階が変わったときだけ絵を差し替える。 */
  setWorkshop(level: number, crafting: boolean): void {
    this.crafting = crafting && level > 0;
    const stage = workshopStage(level);
    if (stage === this.stage) return;
    this.stage = stage;
    const { workshop } = this;
    workshop.sprite.visible = stage > 0;
    if (stage === 0) return;
    workshop.name = `workshop-${stage}`;
    workshop.sprite.texture = this.tex.first(workshop.name);
    this.shopSmoke.moveTo(workshop.sprite, WORKSHOP_CHIMNEY[stage]);
  }

  /** 工場都市の完成した段階の数（Ruling AW）。完成した建物だけ見せる。見せている数を返す。 */
  setCity(built: number): number {
    const n = cityBuildings(built);
    if (n !== this.cityShown) {
      this.cityShown = n;
      this.city.forEach((b, i) => (b.sprite.visible = i < n));
    }
    return n;
  }

  /** 地上の時刻（0..24）と空の明るさ。太陽と月を動かし、昼は星とやぐらの明かりを消す。 */
  setDaytime(hours: number, light: SkyLight): void {
    this.lamp.alpha = 1 - 0.85 * light.day;
    this.bodies.setDaytime(hours, light);
  }

  /**
   * 毎フレーム。visible は画面に見えている世界の四角（地上が見えていなければ、ベルトのほかは何もしない）。
   * still：動きを減らす設定。
   */
  update(time: number, clock: BeltClock, still: boolean, visible: Rect): void {
    const dist = clock.surface;
    const belt = this.tex.anim("belt");
    this.belt.texture = belt[beltFrame(dist, belt.length)]!;

    const dt = Number.isNaN(this.lastTime) ? 0 : Math.max(0, Math.min(0.1, time - this.lastTime));
    this.lastTime = time;
    const moved = dist !== this.lastDist;
    this.lastDist = dist;
    if (visible.y > SURFACE_H) return;
    if (!still) this.idle += dt;
    const t = this.idle;

    // 車輪は実際の流れで回る（止まっていれば止まる）
    this.wheel.texture = this.tex.anim("headframe-wheel")[beltFrame(dist, 4)]!;
    for (const { sprite, name } of this.loops)
      if (sprite.visible) sprite.texture = this.tex.at(name, t);
    this.bodies.twinkle(t, still);
    this.workers.walk(t);

    // 本社の煙は、流れているあいだ多めに（ゆっくり切り替える）。工房の煙は、作っているあいだだけ
    this.flowing += ((moved ? 1 : 0) - this.flowing) * Math.min(1, dt * 1.5);
    this.hqSmoke.rise(t, still ? 0 : 0.45 + 0.55 * this.flowing);
    this.shopSmoke.rise(t, !still && this.crafting ? 1 : 0);
  }
}

/** 建物の絵（ほかと同じ 2 倍）。下を at の下端（地面）にそろえる。 */
function building(tex: SpriteTextures, name: string, at: Rect): Loop {
  const sprite = pixelSprite(tex.first(name));
  sprite.position.set(at.x, at.y + at.h + 4 - sprite.height);
  return { sprite, name };
}

/** 縦穴のやぐら（車輪と旗は Surface が動かす）。 */
function headframe(): Graphics {
  const g = new Graphics();
  const top = HEADFRAME_TOP;
  g.rect(SHAFT_LEFT - 6, top + 8, 8, GROUND_Y - top - 8).fill(0x8a5a30);
  g.rect(SHAFT_LEFT + SHAFT_W - 2, top + 8, 8, GROUND_Y - top - 8).fill(0x8a5a30);
  for (let y = top + 28; y < GROUND_Y - 8; y += 28) {
    g.rect(SHAFT_LEFT - 6, y, SHAFT_W + 12, 4).fill(0x5a3a1e);
  }
  g.rect(SHAFT_LEFT - 10, top, SHAFT_W + 20, 10).fill(0xb9814a);
  // 巻き上げ車輪の支えと綱
  g.rect(SHAFT_X - 2, top - 6, 4, 6).fill(0x5a3a1e);
  g.rect(SHAFT_X - 1, top - 6, 2, GROUND_Y - top + 6).fill({ color: 0x120e09, alpha: 0.6 });
  // 小さな明かり
  g.rect(SHAFT_LEFT + SHAFT_W + 6, top + 14, 6, 6).fill(0xffd98a);
  return g;
}

/** やぐらの明かりの光の輪。夜だけ（昼は薄く）：setDaytime が濃さを変える。 */
function lampGlow(): Graphics {
  return new Graphics()
    .circle(SHAFT_LEFT + SHAFT_W + 9, HEADFRAME_TOP + 17, 18)
    .fill({ color: 0xf2a33a, alpha: 0.12 });
}

function flagPole(): Graphics {
  const g = new Graphics();
  g.rect(FLAG_POLE_X, HEADFRAME_TOP - 30, 2, 30).fill(0x5a3a1e);
  g.rect(FLAG_POLE_X - 1, HEADFRAME_TOP - 32, 4, 3).fill(0xffd98a);
  return g;
}

const PUFFS = 4;
const PUFF_LIFE = 3.2;

/** 煙突の煙。かたまりが順にずれて、上がっては消える。 */
class Smoke {
  private readonly puffs: Sprite[] = [];
  /** 煙突の先。 */
  private x = 0;
  private y = 0;

  /** lead：時間をずらす秒数（2 本の煙が同じ形にならないように）。 */
  constructor(
    tex: SpriteTextures,
    view: Container,
    private readonly lead: number,
  ) {
    for (let k = 0; k < PUFFS; k++) {
      const p = pixelSprite(tex.first("smoke"), 0.5);
      p.alpha = 0;
      this.puffs.push(p);
    }
    view.addChild(...this.puffs);
  }

  /** 建物の絵の中の、煙突の先（ドット）から出す。 */
  moveTo(building: Sprite, chimney: { x: number; y: number }): void {
    this.x = building.x + chimney.x * PX;
    this.y = building.y + chimney.y * PX;
  }

  /** amount：出す量（0..1。0 なら出さない）。 */
  rise(t: number, amount: number): void {
    for (let k = 0; k < PUFFS; k++) {
      const p = this.puffs[k]!;
      p.visible = amount > 0;
      if (!p.visible) continue;
      const f = puffAt(((t + this.lead) / PUFF_LIFE + k / PUFFS) % 1, k);
      p.position.set(this.x + f.dx, this.y + f.dy);
      p.scale.set(PX * f.scale);
      p.alpha = f.alpha * amount;
    }
  }
}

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

/** 道ごとに 1 人の作業員。 */
class Workers {
  private readonly sprites: Sprite[];

  constructor(
    private readonly tex: SpriteTextures,
    view: Container,
  ) {
    this.sprites = ROUTES.map(() => pixelSprite(tex.first("worker"), 0.5, 1));
    view.addChild(...this.sprites);
  }

  walk(t: number): void {
    const frames = this.tex.anim("worker");
    ROUTES.forEach((route, i) => {
      const p = workerAt(route, t);
      const w = this.sprites[i]!;
      w.texture = frames[(p.carry ? 2 : 0) + p.step]!;
      w.scale.x = p.right ? PX : -PX;
      w.position.set(Math.round(p.x), GROUND_Y + 2);
    });
  }
}
