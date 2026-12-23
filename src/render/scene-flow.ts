// 流れるもの：ベルト上の鉱石・インゴット（流量に比例、上限あり）、縦穴の昇降、地上の出荷ベルト、
// ボトルネックの警告マークと、詰まった工程の手前に溜まる鉱石（見た目だけ）。
import { Container, type Sprite, type Texture } from "pixi.js";
import type { LayerLine } from "../core/rates";
import { pixelSprite } from "./draw-helpers";
import {
  congestion,
  contains,
  itemCount,
  lanePositions,
  layerGeometry,
  SURFACE_BELT,
  zoneX,
  type BeltClock,
  type JamStage,
  type LayerGeometry,
} from "./scene-logic";
import type { SpriteTextures } from "./textures";
import { GROUND_Y, SHAFT_X, SURFACE_SPOTS, type Rect, type WorldLayout } from "./world";

/** 縦穴の昇降は地上のベルトのこの倍の速さ。 */
const LIFT_FACTOR = 3;
/** 品物（8x8 を 2 倍）の中心を、ベルトの上面に載る高さへ */
const ON_BELT = -2;
const SURFACE_LANE = { x0: SURFACE_BELT.x0 - 8, x1: SURFACE_BELT.x1 - 8, y: GROUND_Y - 10 };
const DEPOT = SURFACE_SPOTS.depot;

/** 毎フレーム使い回すスプライトの置き場。begin と end のあいだに put したものだけが見える。 */
class Pool {
  readonly view = new Container();
  private used = 0;
  private area: Rect = { x: 0, y: 0, w: 0, h: 0 };
  /** area：この四角の外のものは置かない。 */
  begin(area: Rect): void {
    this.used = 0;
    this.area = area;
  }
  put(tex: Texture, x: number, y: number): void {
    if (!contains(this.area, { x, y })) return;
    let sp = this.view.children[this.used] as Sprite | undefined;
    if (!sp) {
      sp = pixelSprite(tex, 0.5);
      this.view.addChild(sp);
    }
    sp.texture = tex;
    sp.position.set(Math.round(x), Math.round(y));
    sp.visible = true;
    this.used++;
  }
  end(): void {
    for (let i = this.used; i < this.view.children.length; i++)
      this.view.children[i]!.visible = false;
  }
}

export class Flow {
  readonly items = new Pool();
  readonly marks = new Pool();

  constructor(private tex: SpriteTextures) {}

  update(
    layout: WorldLayout,
    lines: LayerLine[],
    view: Rect,
    time: number,
    clock: BeltClock,
  ): void {
    const area: Rect = { x: view.x - 16, y: view.y - 16, w: view.w + 32, h: view.h + 32 };
    this.items.begin(area);
    this.marks.begin(area);
    /** 警告マークの上下のゆれ。 */
    const bob = Math.round(Math.sin(time * 4) * 3);
    const rects = new Map(layout.layers.map((l) => [l.id, l]));

    // 出荷へ向かう層と、その流れの合計、いちばん深い帰りのベルト
    const flowing: LayerLine[] = [];
    let total = 0;
    let deepestOut = GROUND_Y;
    let shipJam = false;
    for (const line of lines) {
      const placed = rects.get(line.layer);
      if (!placed) continue;
      const geo = layerGeometry(placed.rect.y, placed.reach);
      const flow = line.ore + line.ingot;
      if (flow > 0 && geo.reach !== "none") {
        total += flow;
        flowing.push(line);
        deepestOut = Math.max(deepestOut, geo.laneOut.y);
        this.putOnBelts(line, flow, geo, clock.distOf(line.layer));
      }
      if (this.putJams(line, geo, bob)) shipJam = true;
    }
    if (total > 0) {
      // 縦穴は最前線の部屋の天井で終わる
      const liftBottom = Math.min(deepestOut, layout.digChamber.y);
      this.putOnTheWayOut(flowing, itemCount(total), liftBottom, clock.surface);
    }
    if (shipJam) this.putShipJam(flowing[0], bob);

    this.items.end();
    this.marks.end();
  }

  /** 層のベルト：行きは鉱石、帰りは製品（インゴットの割合だけインゴット）。dist：進んだ距離。 */
  private putOnBelts(
    line: LayerLine,
    flow: number,
    { laneIn, laneOut }: LayerGeometry,
    dist: number,
  ): void {
    const ore = this.tex.item("ore", line.layer);
    const ingot = this.tex.item("ingot", line.layer);
    const n = itemCount(flow);
    for (const x of lanePositions(n, dist / (laneIn.x1 - laneIn.x0), laneIn.x0, laneIn.x1)) {
      this.items.put(ore, x, laneIn.y + ON_BELT);
    }
    const ingots = Math.round((n * line.ingot) / flow);
    const xs = lanePositions(n, dist / (laneOut.x1 - laneOut.x0), laneOut.x1, laneOut.x0);
    xs.forEach((x, i) => this.items.put(i < ingots ? ingot : ore, x, laneOut.y + ON_BELT));
  }

  /** 詰まった工程の手前の鉱石の山と、警告マーク。詰まっているのが出荷なら true（putShipJam で出す）。 */
  private putJams(line: LayerLine, geo: LayerGeometry, bob: number): boolean {
    const { warn, pileBefore } = congestion(line);
    for (const stage of pileBefore) {
      if (stage === "ship") continue;
      this.pile(this.tex.item("ore", line.layer), pileX(stage), geo.laneIn.y + ON_BELT);
    }
    if (warn && warn !== "ship") {
      // ベルトの上の鉱石の山の上（見出しの横には「ボトルネック」の文字）
      this.marks.put(this.tex.first("warn"), pileX(warn), geo.warnY + bob);
    }
    return warn === "ship";
  }

  /** 縦穴を上がって（liftBottom から）、地上のベルトで出荷所へ。n 個ずつ、流れている層の品物を順に。 */
  private putOnTheWayOut(
    flowing: readonly LayerLine[],
    n: number,
    liftBottom: number,
    dist: number,
  ): void {
    const depth = liftBottom - GROUND_Y;
    const lift =
      depth > 0 ? lanePositions(n, (dist * LIFT_FACTOR) / depth, liftBottom, GROUND_Y) : [];
    const { x0, x1, y: beltY } = SURFACE_LANE;
    const surface = lanePositions(n, dist / (x1 - x0), x0, x1);
    for (let i = 0; i < n; i++) {
      const tex = this.productOf(flowing[i % flowing.length]!);
      const y = lift[i];
      if (y !== undefined) this.items.put(tex, SHAFT_X, y);
      this.items.put(tex, surface[i]!, beltY);
    }
  }

  /** 出荷所の手前の品物の山と、出荷所の上の警告マーク。 */
  private putShipJam(line: LayerLine | undefined, bob: number): void {
    if (line) this.pile(this.productOf(line), DEPOT.x - 16, SURFACE_LANE.y);
    this.marks.put(this.tex.first("warn"), DEPOT.x + DEPOT.w / 2, DEPOT.y - 18 + bob);
  }

  /** 層から出荷する品物の絵（精錬していればインゴット）。 */
  private productOf(line: LayerLine): Texture {
    return this.tex.item(line.ingot > 0 ? "ingot" : "ore", line.layer);
  }

  /** 6 個の山（3・2・1 段） */
  private pile(tex: Texture, cx: number, baseY: number): void {
    const rows = [3, 2, 1];
    rows.forEach((count, r) => {
      for (let i = 0; i < count; i++) {
        const x = cx + (i - (count - 1) / 2) * 14;
        this.items.put(tex, x, baseY - r * 10);
      }
    });
  }
}

/** 工程の手前（左隣の工程との隙間）の x。 */
function pileX(stage: Exclude<JamStage, "ship">): number {
  if (stage === "mine") return zoneX("mine").x0 - 20;
  const prev = stage === "transport" ? zoneX("mine") : zoneX("transport");
  return (prev.x1 + zoneX(stage).x0) / 2;
}
