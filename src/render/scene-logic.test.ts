import { describe, it, expect } from "vite-plus/test";
import type { LayerLine } from "../core/rates";
import { viewRect } from "./camera";
import {
  BeltClock,
  BELT_MAX,
  BELT_MIN,
  beltSpeed,
  CAT_EAT_MS,
  CAT_ANNOY_PETS,
  CAT_ANNOY_S,
  CAT_HEART_S,
  CAT_HISS_S,
  catAngryAt,
  catHeartAt,
  catHissShake,
  catPetCount,
  catPetHop,
  MAX_ITEMS,
  congestion,
  contains,
  digHint,
  digHintAlpha,
  fixedRandom,
  intersects,
  itemCount,
  lanePositions,
  layerEarnText,
  powerLiveText,
  stageLiveText,
  placeInView,
  layerGeometry,
  lineMarks,
  newCatBrain,
  stepCat,
  zoneX,
} from "./scene-logic";
import { GRID_TOP, LAYER_H, ROWS, SHAFT_X, SLOT, ZONES } from "./world";

const line = (p: Partial<LayerLine>): LayerLine => ({
  layer: "topsoil",
  ore: 0,
  ingot: 0,
  moneyPerSec: 0,
  bottleneck: null,
  smeltShort: false,
  ...p,
});

describe("fixedRandom", () => {
  it("gives the same numbers for the same seed, so the stars stay where they are", () => {
    const rnd = fixedRandom(12345);
    expect([rnd(), rnd(), rnd()]).toEqual([
      0.8275770242325962, 0.6524071616586298, 0.8374803168699145,
    ]);
    const other = fixedRandom(777);
    for (let i = 0; i < 1000; i++) {
      const v = other();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("items on belts", () => {
  it("count grows with flow and is capped", () => {
    expect(itemCount(0)).toBe(0);
    expect(itemCount(Number.NaN)).toBe(0);
    expect(itemCount(0.2)).toBe(1);
    expect(itemCount(2)).toBeGreaterThan(itemCount(1));
    expect(itemCount(1e9)).toBe(MAX_ITEMS);
  });
  it("positions are evenly spaced and wrap with phase, in either direction", () => {
    expect(lanePositions(4, 0, 0, 100)).toEqual([0, 25, 50, 75]);
    expect(lanePositions(2, 0.75, 0, 100)).toEqual([75, 25]);
    expect(lanePositions(2, 0.25, 100, 0)).toEqual([75, 25]);
    expect(lanePositions(0, 0.5, 0, 100)).toEqual([]);
  });
});

describe("layer geometry", () => {
  it("keeps hall, lanes and tunnel inside the layer and lanes below the machine grid", () => {
    const top = 576;
    const g = layerGeometry(top);
    for (const y of [
      g.hall.y,
      g.hall.y + g.hall.h,
      g.laneIn.y,
      g.laneOut.y,
      g.tunnel.y + g.tunnel.h,
    ]) {
      expect(y).toBeGreaterThan(top);
      expect(y).toBeLessThan(top + LAYER_H);
    }
    expect(g.laneIn.y - 16).toBeGreaterThanOrEqual(top + GRID_TOP + ROWS * SLOT + 24); // グリッド＋「×N」の下
    expect(g.laneIn.x0).toBe(zoneX("mine").x0);
    expect(g.tunnel.x + g.tunnel.w).toBe(g.hall.x);
  });
});

describe("line marks", () => {
  it("puts the stage headers above their zones in flow order with arrows between them", () => {
    const top = 576;
    const m = lineMarks(top);
    expect(m.headers.map((h) => h.stage)).toEqual(["mine", "transport", "smelt", "power"]);
    for (const h of m.headers) {
      const z = ZONES[h.stage];
      expect(h.x).toBe((z.x0 + z.x1) / 2);
      expect(h.y).toBeGreaterThan(top);
      expect(h.y).toBeLessThan(top + GRID_TOP);
    }
    // 採掘 → 運搬 → 精錬 の 2 本（電力は流れの外なので矢印なし）
    expect(m.arrows).toHaveLength(2);
    expect(m.arrows[0]!.x).toBeGreaterThan(ZONES.mine.x1);
    expect(m.arrows[0]!.x).toBeLessThan(ZONES.transport.x0);
    expect(m.arrows[1]!.x).toBeGreaterThan(ZONES.transport.x1);
    expect(m.arrows[1]!.x).toBeLessThan(ZONES.smelt.x0);
    for (const a of m.arrows) expect(a.y).toBe(m.headers[0]!.y);
    // 「出荷へ」は縦穴のすぐ右、広間へ入る横穴の中（戻りのベルトの上）
    const g = layerGeometry(top);
    expect(m.toShip.x).toBeGreaterThan(SHAFT_X);
    expect(m.toShip.x).toBeLessThan(g.hall.x);
    expect(m.toShip.y).toBeGreaterThan(g.tunnel.y);
    expect(m.toShip.y).toBeLessThan(g.laneOut.y);
  });
});

describe("congestion", () => {
  it("warns on the bottleneck stage and piles ore before jammed stages", () => {
    expect(congestion(line({}))).toEqual({ warn: null, pileBefore: [] });
    // 採掘が律速なのは普通の状態（詰まりではない）ので、警告は出さない
    expect(congestion(line({ bottleneck: "mine" }))).toEqual({ warn: null, pileBefore: [] });
    expect(congestion(line({ bottleneck: "transport" }))).toEqual({
      warn: "transport",
      pileBefore: ["transport"],
    });
    expect(
      congestion(line({ bottleneck: "ship", smeltShort: true, ore: 2, ingot: 1 })).pileBefore,
    ).toEqual(["ship", "smelt"]);
  });
  it("does not pile before smelting when the layer has no smelter at all (raw ore is by design)", () => {
    expect(
      congestion(line({ bottleneck: "transport", smeltShort: true, ore: 3, ingot: 0 })),
    ).toEqual({ warn: "transport", pileBefore: ["transport"] });
  });
});

describe("culling helpers", () => {
  it("view rect follows camera and zoom", () => {
    const r = viewRect({ x: 500, y: 400, zoom: 2 }, { w: 800, h: 600 });
    expect(r).toEqual({ x: 300, y: 250, w: 400, h: 300 });
    expect(intersects(r, { x: 690, y: 540, w: 20, h: 20 })).toBe(true);
    expect(intersects(r, { x: 700, y: 540, w: 20, h: 20 })).toBe(false);
    expect(contains(r, { x: 300, y: 250 })).toBe(true);
    expect(contains(r, { x: 700, y: 250 })).toBe(false);
  });
});

describe("cat brain", () => {
  it("walks normally, sleeps when mood is near zero, eats briefly after being fed", () => {
    let b = newCatBrain(80);
    expect(b.pose).toBe("walk");
    b = stepCat(b, 79.9, 1000);
    expect(b.pose).toBe("walk");
    b = stepCat(b, 5, 2000);
    expect(b.pose).toBe("sleep");
    b = stepCat(b, 45, 3000); // 餌で跳ね上がる
    expect(b.pose).toBe("eat");
    b = stepCat(b, 44.99, 3000 + CAT_EAT_MS - 1);
    expect(b.pose).toBe("eat");
    b = stepCat(b, 44.98, 3000 + CAT_EAT_MS);
    expect(b.pose).toBe("walk");
    expect(newCatBrain(3).pose).toBe("sleep");
  });
});

describe("first-dig hint", () => {
  it("shows only before the first click, worded for the pointer type", () => {
    expect(digHint(0, false)).toBe("map.digHint.click");
    expect(digHint(0, true)).toBe("map.digHint.tap");
    expect(digHint(1, false)).toBeNull();
    expect(digHint(5, true)).toBeNull();
  });
  it("pulses between dim and full but never vanishes", () => {
    const xs = Array.from({ length: 60 }, (_, i) => digHintAlpha(i * 0.05));
    expect(Math.max(...xs)).toBeCloseTo(1, 2);
    expect(Math.min(...xs)).toBeGreaterThan(0.59);
    expect(Math.min(...xs)).toBeLessThan(0.65);
  });
});

describe("placeInView (labels of layers not reached yet)", () => {
  const layer = { x: 0, y: 576, w: 896, h: 384 };
  const size = { w: 170, h: 36 };
  const centre = { x: 448, y: 768 };
  it("keeps the label where it is when it is fully visible", () => {
    expect(placeInView(centre, size, layer, { x: 0, y: 0, w: 896, h: 1400 }, 16)).toEqual(centre);
  });
  it("moves it inside the visible part on a narrow phone screen (no lone glyph at the edge)", () => {
    // 390px のスマホ・拡大率 1：世界の 0..390 だけが見える
    const p = placeInView(centre, size, layer, { x: 0, y: 422, w: 390, h: 844 }, 16);
    expect(p.x - size.w / 2).toBeGreaterThanOrEqual(16);
    expect(p.x + size.w / 2).toBeLessThanOrEqual(390 - 16);
    expect(p.y).toBe(768);
  });
  it("follows the visible part of the layer vertically", () => {
    // 層の上の端だけが見えている
    const p = placeInView(centre, size, layer, { x: 0, y: 0, w: 896, h: 700 }, 16);
    expect(p.y - size.h / 2).toBeGreaterThanOrEqual(576 + 16);
    expect(p.y + size.h / 2).toBeLessThanOrEqual(700 - 16);
  });
  it("centres it in the visible part when that is smaller than the label, and leaves it when hidden", () => {
    const p = placeInView(centre, size, layer, { x: 0, y: 0, w: 100, h: 600 }, 16);
    expect(p).toEqual({ x: 50, y: 588 });
    expect(placeInView(centre, size, layer, { x: 0, y: 0, w: 896, h: 500 }, 16)).toEqual(centre);
  });
});

describe("belts follow what is built (Ruling AY 5)", () => {
  const top = 192;
  it("with smelters (or process machines) the belts reach the smelt zone, as before", () => {
    const g = layerGeometry(top, "smelt");
    expect(g.laneIn.x1).toBe((ZONES.smelt.x0 + ZONES.smelt.x1) / 2);
    expect(g.laneOut.x1).toBe(ZONES.smelt.x1);
    expect(g.turn).toBeNull();
    expect(layerGeometry(top)).toEqual(g);
  });
  it("without smelters the in-lane ends at the transport zone and turns down to the out-lane", () => {
    const g = layerGeometry(top, "transport");
    expect(g.laneIn.x1).toBe(ZONES.transport.x1);
    expect(g.laneOut.x1).toBe(ZONES.transport.x1);
    expect(g.laneIn.x1).toBeLessThan(ZONES.smelt.x0);
    expect(g.turn).toEqual({ x: ZONES.transport.x1, y0: g.laneIn.y, y1: g.laneOut.y });
  });
  it("no line machines: no belts", () => {
    expect(layerGeometry(top, "none").reach).toBe("none");
  });
});

describe("belt speed follows the flow", () => {
  it("stops at 0, grows with the flow, stays readable", () => {
    expect(beltSpeed(0)).toBe(0);
    expect(beltSpeed(Number.NaN)).toBe(0);
    expect(beltSpeed(-1)).toBe(0);
    const flows = [1e-3, 0.1, 1, 3, 10, 100, 1e4, 1e9, 1e30];
    const v = flows.map((f) => beltSpeed(f));
    for (let i = 1; i < v.length; i++) expect(v[i]!).toBeGreaterThanOrEqual(v[i - 1]!);
    expect(v[0]).toBe(BELT_MIN);
    expect(v[v.length - 1]).toBe(BELT_MAX);
    expect(beltSpeed(10)).toBeGreaterThan(beltSpeed(1));
  });
  it("a power shortage visibly slows the belt, but it keeps moving", () => {
    expect(beltSpeed(10, 0.5)).toBeCloseTo(beltSpeed(10) / 2);
    expect(beltSpeed(10, 0)).toBeGreaterThan(0);
    expect(beltSpeed(10, 2)).toBe(beltSpeed(10));
  });
});

describe("live label texts", () => {
  it("stage: rate per second and the multiplier with one decimal", () => {
    const st = { rate: 12, capacity: 20, util: 0.6, mul: 1, bottleneck: false };
    expect(stageLiveText(st)).toBe("12.0/秒 ×1.0");
    expect(stageLiveText({ ...st, rate: 12_345, mul: 2.25 })).toBe("1.23万/秒 ×2.3");
  });
  it("power: use/gen, and the shortfall when short", () => {
    expect(powerLiveText({ gen: 20, use: 10, efficiency: 1, util: 0.5 })).toEqual({
      text: "10.0/20.0",
      short: null,
    });
    expect(powerLiveText({ gen: 10, use: 22, efficiency: 10 / 22, util: 1 }).short).toBe(
      "効率 45%",
    );
  });
  it("layer earnings like the top bar's income, with the share when more than one layer earns", () => {
    const l = { layer: "topsoil", stages: {}, money: 1234, share: 0.456, shipBottleneck: false };
    expect(layerEarnText(l)).toBe("+1,234/秒（46%）");
    expect(layerEarnText({ ...l, share: null })).toBe("+1,234/秒");
    expect(layerEarnText({ ...l, share: 0.001 })).toBe("+1,234/秒（<1%）");
  });
});

describe("BeltClock", () => {
  const ln = (layer: string, ore: number) => line({ layer, ore });
  it("advances each layer by its belt speed and stops with no flow", () => {
    const c = new BeltClock();
    c.setRates([ln("topsoil", 1), ln("bedrock", 0)], 1);
    c.advance(0.5);
    expect(c.distOf("topsoil")).toBeCloseTo(beltSpeed(1) * 0.5);
    expect(c.distOf("bedrock")).toBe(0);
    expect(c.surface).toBeCloseTo(beltSpeed(1) * 0.5);
  });
  it("drops layers that are gone (a new game or a relocation)", () => {
    const c = new BeltClock();
    c.setRates([ln("topsoil", 1), ln("bedrock", 2), ln("iron", 3)], 1);
    c.advance(1);
    c.setRates([ln("topsoil", 1)], 1);
    expect(c.layers()).toEqual(["topsoil"]);
    expect(c.distOf("iron")).toBe(0);
    expect(c.distOf("topsoil")).toBeGreaterThan(0);
  });
});

describe("petting the cat (play-test: touching the cat did nothing)", () => {
  it("hops twice at the start, then stands still", () => {
    expect(catPetHop(0)).toBe(-0);
    expect(catPetHop(0.125)).toBeLessThan(-4);
    expect(catPetHop(0.375)).toBeLessThan(-4);
    expect(catPetHop(0.6)).toBe(0);
    expect(catPetHop(-1)).toBe(0);
  });
  it("does not hop with reduced motion", () => {
    expect(catPetHop(0.125, true)).toBe(0);
  });
  it("the heart rises and fades, then is gone", () => {
    const a = catHeartAt(0)!;
    const b = catHeartAt(CAT_HEART_S * 0.9)!;
    expect(a.alpha).toBe(1);
    expect(b.dy).toBeLessThan(a.dy);
    expect(b.alpha).toBeLessThan(0.5);
    expect(catHeartAt(CAT_HEART_S)).toBeNull();
    expect(catHeartAt(Number.NEGATIVE_INFINITY)).toBeNull();
  });
  it("with reduced motion the heart stays in place and only fades", () => {
    const at = catHeartAt(CAT_HEART_S * 0.8, true)!;
    expect([at.dx, at.dy]).toEqual([0, 0]);
    expect(at.alpha).toBeLessThan(1);
  });
});

describe("petting the cat too much (play-test: it should hiss)", () => {
  const mash = (times: number[]) => {
    let recent: number[] = [];
    const out: boolean[] = [];
    for (const t of times) {
      const r = catPetCount(recent, t);
      recent = r.recent;
      out.push(r.hiss);
    }
    return out;
  };
  it(`hisses on the ${CAT_ANNOY_PETS}th pet within ${CAT_ANNOY_S}s, then counts again`, () => {
    const quick = Array.from({ length: CAT_ANNOY_PETS * 2 }, (_, i) => i * 0.3);
    const out = mash(quick);
    expect(out.indexOf(true)).toBe(CAT_ANNOY_PETS - 1);
    expect(out.lastIndexOf(true)).toBe(CAT_ANNOY_PETS * 2 - 1);
    expect(out.filter(Boolean)).toHaveLength(2);
  });
  it("never hisses at a calm pace", () => {
    const calm = Array.from({ length: 30 }, (_, i) => i * (CAT_ANNOY_S / (CAT_ANNOY_PETS - 1)));
    expect(mash(calm).some(Boolean)).toBe(false);
  });
  it("shakes briefly, not with reduced motion", () => {
    expect(Math.abs(catHissShake(0))).toBe(1);
    expect(catHissShake(0.01)).not.toBe(catHissShake(0.06));
    expect(catHissShake(1)).toBe(0);
    expect(catHissShake(0, true)).toBe(0);
  });
  it("the anger mark shows only while hissing and stays put with reduced motion", () => {
    expect(catAngryAt(0)).not.toBeNull();
    expect(catAngryAt(CAT_HISS_S)).toBeNull();
    expect(catAngryAt(Number.NEGATIVE_INFINITY)).toBeNull();
    expect(catAngryAt(0.3, true)).toEqual({ dy: 0, scale: 1 });
  });
});
