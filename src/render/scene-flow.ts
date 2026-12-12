// 流れるもの：ベルト上の鉱石・インゴット（流量に比例、上限あり）、縦穴の昇降、地上の出荷ベルト、
// ボトルネックの警告マークと、詰まった工程の手前に溜まる鉱石（見た目だけ）。
import { Container, Sprite, type Texture } from "pixi.js";
import type { LayerLine } from "../core/rates";
import {
  beltSpeed,
  congestion,
  contains,
  itemCount,
  lanePositions,
  layerGeometry,
  PX,
  zoneX,
  type JamStage,
} from "./scene-logic";
import { SURFACE_BELT } from "./scene-terrain";
import type { SpriteTextures } from "./textures";
import { GROUND_Y, SHAFT_X, SURFACE_SPOTS, type Rect, type WorldLayout } from "./world";

/** 縦穴の昇降は地上のベルトのこの倍の速さ。 */
const LIFT_FACTOR = 3;
/** 品物（8x8 を 2 倍）の中心を、ベルトの上面に載る高さへ */
const ON_BELT = -2;
const SURFACE_LANE = { x0: SURFACE_BELT.x0 - 8, x1: SURFACE_BELT.x1 - 8, y: GROUND_Y - 10 };
const DEPOT = SURFACE_SPOTS.depot;

/**
 * ベルトの進んだ距離（ワールド px）。層ごとの流れの速さ（beltSpeed）で毎フレーム進め、ベルトの
 * 模様と載っている品物が同じだけ動く。速さはレートが変わったときだけ決め直す。
 */
export class BeltClock {
  private dist = new Map<string, number>();
  private speed = new Map<string, number>();
  private surfaceSpeed = 0;
  /** 地上のベルト（全層の合計の流れ）の進んだ距離。 */
  surface = 0;

  /** レートが変わったとき：層ごとの流れと電力の効率から速さを決める。 */
  setRates(lines: readonly LayerLine[], efficiency: number): void {
    let total = 0;
    for (const l of lines) {
      const flow = l.ore + l.ingot;
      total += flow;
      this.speed.set(l.layer, beltSpeed(flow, efficiency));
    }
    this.surfaceSpeed = beltSpeed(total, efficiency);
  }

  advance(dt: number): void {
    for (const [id, v] of this.speed)
      if (v > 0) this.dist.set(id, (this.dist.get(id) ?? 0) + v * dt);
    this.surface += this.surfaceSpeed * dt;
  }

  distOf(layer: string): number {
    return this.dist.get(layer) ?? 0;
  }
}

/** 毎フレーム使い回すスプライトの置き場。 */
class Pool {
  readonly view = new Container();
  private used = 0;
  constructor(private scale: number) {}
  begin(): void {
    this.used = 0;
  }
  put(tex: Texture, x: number, y: number, view: Rect): Sprite | null {
    if (!contains(view, { x, y })) return null;
    let sp = this.view.children[this.used] as Sprite | undefined;
    if (!sp) {
      sp = new Sprite(tex);
      sp.anchor.set(0.5);
      sp.scale.set(this.scale);
      this.view.addChild(sp);
    }
    sp.texture = tex;
    sp.position.set(Math.round(x), Math.round(y));
    sp.visible = true;
    this.used++;
    return sp;
  }
  end(): void {
    for (let i = this.used; i < this.view.children.length; i++)
      this.view.children[i]!.visible = false;
  }
}

export class Flow {
  readonly items: Pool = new Pool(PX);
  readonly marks: Pool = new Pool(PX);

  constructor(private tex: SpriteTextures) {}

  update(
    layout: WorldLayout,
    lines: LayerLine[],
    view: Rect,
    time: number,
    clock: BeltClock,
  ): void {
    const items = this.items;
    const marks = this.marks;
    items.begin();
    marks.begin();
    const pad: Rect = { x: view.x - 16, y: view.y - 16, w: view.w + 32, h: view.h + 32 };
    const rects = new Map(layout.layers.map((l) => [l.id, l]));

    let total = 0;
    let deepestOut = GROUND_Y;
    let shipJam = false;
    const flowing: LayerLine[] = [];

    for (const line of lines) {
      const placed = rects.get(line.layer);
      if (!placed) continue;
      const geo = layerGeometry(placed.rect.y, placed.reach);
      const dist = clock.distOf(line.layer);
      const flow = line.ore + line.ingot;
      const ore = this.tex.item("ore", line.layer);
      const ingot = this.tex.item("ingot", line.layer);

      if (flow > 0 && geo.reach !== "none") {
        total += flow;
        flowing.push(line);
        deepestOut = Math.max(deepestOut, geo.laneOut.y);
        const n = itemCount(flow);
        const inn = geo.laneIn;
        for (const x of lanePositions(n, dist / (inn.x1 - inn.x0), inn.x0, inn.x1)) {
          items.put(ore, x, inn.y + ON_BELT, pad);
        }
        const out = geo.laneOut;
        const ingots = Math.round((n * line.ingot) / flow);
        const xs = lanePositions(n, dist / (out.x1 - out.x0), out.x1, out.x0);
        xs.forEach((x, i) => items.put(i < ingots ? ingot : ore, x, out.y + ON_BELT, pad));
      }

      const jam = congestion(line);
      for (const stage of jam.pileBefore) {
        if (stage === "ship") shipJam = true;
        else this.pile(ore, pileX(stage), geo.laneIn.y + ON_BELT, pad);
      }
      if (jam.warn === "ship") shipJam = true;
      else if (jam.warn) {
        // 詰まった工程の手前の、ベルトの上の鉱石の山の上（見出しの横には「ボトルネック」の文字）
        const bob = Math.round(Math.sin(time * 4) * 3);
        marks.put(this.tex.first("warn"), pileX(jam.warn), geo.warnY + bob, pad);
      }
    }

    // 縦穴を上がって、地上のベルトで出荷所へ（縦穴は最前線の部屋の天井で終わる）
    const liftBottom = Math.min(deepestOut, layout.digChamber.y);
    if (total > 0) {
      const n = itemCount(total);
      const lift =
        liftBottom > GROUND_Y
          ? lanePositions(
              n,
              (clock.surface * LIFT_FACTOR) / (liftBottom - GROUND_Y),
              liftBottom,
              GROUND_Y,
            )
          : [];
      const surf = lanePositions(
        n,
        clock.surface / (SURFACE_LANE.x1 - SURFACE_LANE.x0),
        SURFACE_LANE.x0,
        SURFACE_LANE.x1,
      );
      for (let i = 0; i < n; i++) {
        const line = flowing[i % flowing.length]!;
        const tex = this.tex.item(line.ingot > 0 ? "ingot" : "ore", line.layer);
        const y = lift[i];
        if (y !== undefined) items.put(tex, SHAFT_X, y, pad);
        items.put(tex, surf[i]!, SURFACE_LANE.y, pad);
      }
    }
    if (shipJam) {
      const line = flowing[0];
      if (line) {
        const kind = line.ingot > 0 ? "ingot" : "ore";
        this.pile(this.tex.item(kind, line.layer), DEPOT.x - 16, SURFACE_LANE.y, pad);
      }
      const bob = Math.round(Math.sin(time * 4) * 3);
      marks.put(this.tex.first("warn"), DEPOT.x + DEPOT.w / 2, DEPOT.y - 18 + bob, pad);
    }

    items.end();
    marks.end();
  }

  /** 6 個の山（3・2・1 段） */
  private pile(tex: Texture, cx: number, baseY: number, view: Rect): void {
    const rows = [3, 2, 1];
    rows.forEach((count, r) => {
      for (let i = 0; i < count; i++) {
        const x = cx + (i - (count - 1) / 2) * 14;
        this.items.put(tex, x, baseY - r * 10, view);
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
