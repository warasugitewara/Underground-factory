import { describe, it, expect } from "vite-plus/test";
import {
  clampCamera,
  followTopStop,
  panBy,
  screenToWorld,
  zoomAt,
  centerOn,
  snapZoom,
  stepZoom,
  wheelZoomStep,
  ZOOM_MIN,
  ZOOM_MAX,
  ZOOM_STEPS,
  WHEEL_NOTCH,
  FIT_MIN,
  fitZoom,
  zoomStops,
} from "./camera";

const view = { w: 800, h: 600 };
const world = { w: 1920, h: 4000 };

describe("camera", () => {
  it("zoomAt keeps the pointed world point fixed", () => {
    const cam = { x: 900, y: 700, zoom: 1 };
    const pt = { x: 200, y: 450 };
    const before = screenToWorld(cam, pt, view);
    const next = zoomAt(cam, 2, pt, view);
    expect(next.zoom).toBe(2);
    const after = screenToWorld(next, pt, view);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });
  it("zoomAt clamps zoom", () => {
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, 100, { x: 0, y: 0 }, view).zoom).toBe(ZOOM_MAX);
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, 0.001, { x: 0, y: 0 }, view).zoom).toBe(ZOOM_MIN);
  });
  it("clampCamera keeps the view inside the world and zoom within 0.5..4", () => {
    const c = clampCamera({ x: -500, y: 99999, zoom: 10 }, view, world);
    expect(c.zoom).toBe(4);
    expect(c.x).toBe(view.w / 2 / 4);
    expect(c.y).toBe(world.h - view.h / 2 / 4);
    expect(clampCamera({ x: 0, y: 0, zoom: 0.1 }, view, world).zoom).toBe(0.5);
  });
  it("clampCamera left-aligns a world narrower than the view (the shop floats on the right)", () => {
    // 世界の左端が画面の左端。右に余る場所はショップの下になる
    for (const x of [-1000, 0, 500, 99999]) {
      const c = clampCamera({ x, y: 0, zoom: 0.5 }, { w: 4000, h: 600 }, world);
      expect(c.x).toBe(4000 / 2 / 0.5);
      expect(screenToWorld(c, { x: 0, y: 0 }, { w: 4000, h: 600 }).x).toBe(0);
    }
  });
  it("clampCamera keeps the world pannable out from under a right-hand panel (inset)", () => {
    // 1024px の PC：右 384px はショップと拡大縮小の列。世界 896px は残り 640px に収まらない
    const v = { w: 1024, h: 768 };
    const w = { w: 896, h: 4000 };
    const inset = 384;
    const left = clampCamera({ x: -1e9, y: 0, zoom: 1 }, v, w, inset);
    expect(screenToWorld(left, { x: 0, y: 0 }, v).x).toBe(0);
    // 右端まで動かすと、世界の右端がパネルの左端にちょうど来る
    const right = clampCamera({ x: 1e9, y: 0, zoom: 1 }, v, w, inset);
    expect(screenToWorld(right, { x: v.w - inset, y: 0 }, v).x).toBe(w.w);
    expect(right.x).toBeGreaterThan(left.x);
    // 間の値はそのまま
    const mid = (left.x + right.x) / 2;
    expect(clampCamera({ x: mid, y: 0, zoom: 1 }, v, w, inset).x).toBe(mid);
    // 1280px なら パネルの左（896px）に収まるので左寄せのまま動かない
    const wide = { w: 1280, h: 800 };
    for (const x of [-1e9, 1e9]) {
      const c = clampCamera({ x, y: 0, zoom: 1 }, wide, w, inset);
      expect(screenToWorld(c, { x: 0, y: 0 }, wide).x).toBe(0);
    }
    // 拡大するとまた動かせる
    const z = clampCamera({ x: 1e9, y: 0, zoom: 1.5 }, wide, w, inset);
    expect(screenToWorld(z, { x: wide.w - inset, y: 0 }, wide).x).toBeCloseTo(w.w, 9);
  });
  it("clampCamera centers vertically when the world is shorter than the view", () => {
    const cy = clampCamera({ x: 0, y: 0, zoom: 0.5 }, { w: 800, h: 9000 }, world);
    expect(cy.y).toBe(world.h / 2);
  });
  it("clampCamera lets the world's top edge come down below a top HUD (insetTop)", () => {
    const v = { w: 1280, h: 800 };
    const w = { w: 1792, h: 5000 };
    const top = clampCamera({ x: 0, y: -1e9, zoom: 1 }, v, w, 384, 125);
    // いちばん上まで動かすと、世界の上端（y=0）は画面の 125px に来る
    expect(screenToWorld(top, { x: 0, y: 125 }, v).y).toBeCloseTo(0, 9);
    for (const zoom of [0.5, 1, 1.5357, 2]) {
      const c = clampCamera({ x: 0, y: -1e9, zoom }, v, w, 384, 125);
      expect(screenToWorld(c, { x: 0, y: 125 }, v).y).toBeCloseTo(0, 9);
    }
    // 下の端はこれまでどおり（insetTop で変わらない）
    const bottom = clampCamera({ x: 0, y: 1e9, zoom: 1 }, v, w, 384, 125);
    expect(bottom.y).toBe(clampCamera({ x: 0, y: 1e9, zoom: 1 }, v, w, 384).y);
    // 0 なら前と同じ
    expect(clampCamera({ x: 0, y: -1e9, zoom: 1 }, v, w, 384, 0).y).toBe(v.h / 2);
  });
  it("clampCamera centers a short world in the part below the top HUD", () => {
    const v = { w: 800, h: 1000 };
    const c = clampCamera({ x: 0, y: 0, zoom: 1 }, v, { w: 800, h: 400 }, 0, 200);
    // 見える部分は 200..1000（中央 600）。世界の中央 200 がそこに来る
    expect((200 - c.y) * c.zoom + v.h / 2).toBeCloseTo(600, 9);
  });
  describe("followTopStop: the top HUD grows or shrinks", () => {
    const v = { w: 1280, h: 800 };
    const w = { w: 1792, h: 5000 };
    /** 世界の上端（y=0）が画面の何 px に出ているか。 */
    const worldTopOnScreen = (c: { y: number; zoom: number }) => (0 - c.y) * c.zoom + v.h / 2;
    for (const zoom of [0.5, 1, 1.5357]) {
      it(`at the top stop it stays at the top stop (zoom ${zoom})`, () => {
        const parked = clampCamera({ x: 0, y: -1e9, zoom }, v, w, 384, 99);
        expect(worldTopOnScreen(parked)).toBeCloseTo(99, 9);
        // 帯が2段に折り返して HUD が伸びた：古い位置は新しい範囲の中でも、上の端へ下ろす
        const grown = followTopStop(parked, v, w, 384, 99, 125);
        expect(worldTopOnScreen(grown)).toBeCloseTo(125, 9);
        expect(grown.x).toBe(parked.x);
        // 縮んだときも上の端に付いていく
        expect(worldTopOnScreen(followTopStop(grown, v, w, 384, 125, 99))).toBeCloseTo(99, 9);
        // 0 から（はじめて測った）でも
        const first = clampCamera({ x: 0, y: -1e9, zoom }, v, w, 384, 0);
        expect(worldTopOnScreen(followTopStop(first, v, w, 384, 0, 125))).toBeCloseTo(125, 9);
      });
    }
    it("within a pixel of the top stop counts as the top stop", () => {
      const parked = clampCamera({ x: 0, y: -1e9, zoom: 1 }, v, w, 384, 99);
      const nearly = { ...parked, y: parked.y + 0.9 };
      expect(worldTopOnScreen(followTopStop(nearly, v, w, 384, 99, 125))).toBeCloseTo(125, 9);
    });
    it("away from the top stop the camera is left where it is", () => {
      const deep = clampCamera({ x: 0, y: 2000, zoom: 1 }, v, w, 384, 99);
      expect(followTopStop(deep, v, w, 384, 99, 125)).toEqual(deep);
      const near = { ...clampCamera({ x: 0, y: -1e9, zoom: 1 }, v, w, 384, 99) };
      near.y += 10; // 10px 下を見ている
      expect(followTopStop(near, v, w, 384, 99, 125).y).toBe(near.y);
      // ただし縮んだ範囲の外になれば、これまでどおり収め直す
      const shrink = followTopStop(near, v, w, 384, 99, 0);
      expect(worldTopOnScreen(shrink)).toBeCloseTo(0, 9);
    });
  });
  it("panBy moves the camera opposite to the drag, scaled by zoom", () => {
    expect(panBy({ x: 100, y: 100, zoom: 2 }, 20, -10)).toEqual({ x: 90, y: 105, zoom: 2 });
  });
  it("centerOn sets y only", () => {
    expect(centerOn({ x: 5, y: 6, zoom: 1 }, 77)).toEqual({ x: 5, y: 77, zoom: 1 });
  });
  it("zoom ladder keeps zoom x 2 (sprite scale) an integer", () => {
    expect(ZOOM_STEPS).toEqual([0.5, 1, 1.5, 2, 3, 4]);
    for (const z of ZOOM_STEPS) expect(Number.isInteger(z * 2)).toBe(true);
    expect(ZOOM_STEPS[0]).toBe(ZOOM_MIN);
    expect(ZOOM_STEPS[ZOOM_STEPS.length - 1]).toBe(ZOOM_MAX);
  });
  it("snapZoom picks the nearest rung", () => {
    expect(snapZoom(1)).toBe(1);
    expect(snapZoom(1.2)).toBe(1);
    expect(snapZoom(1.3)).toBe(1.5);
    expect(snapZoom(2.6)).toBe(3);
    expect(snapZoom(0.1)).toBe(0.5);
    expect(snapZoom(99)).toBe(4);
  });
  it("stepZoom moves one rung, from between rungs to the next one in that direction", () => {
    expect(stepZoom(1, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBe(0.5);
    expect(stepZoom(4, 1)).toBe(4);
    expect(stepZoom(0.5, -1)).toBe(0.5);
    expect(stepZoom(1.2, 1)).toBe(1.5);
    expect(stepZoom(1.2, -1)).toBe(1);
  });
  it("wheel zoom steps one rung per notch and accumulates small trackpad deltas", () => {
    expect(wheelZoomStep(0, -WHEEL_NOTCH)).toEqual({ acc: 0, step: 1 });
    expect(wheelZoomStep(0, 120)).toEqual({ acc: 0, step: -1 });
    let r = wheelZoomStep(0, -10);
    expect(r).toEqual({ acc: -10, step: 0 });
    for (let i = 0; i < 3; i++) r = wheelZoomStep(r.acc, -10);
    expect(r.step).toBe(0);
    r = wheelZoomStep(r.acc, -10);
    expect(r).toEqual({ acc: 0, step: 1 });
    // 向きが変わったら溜めた分は捨てる
    expect(wheelZoomStep(-40, 10)).toEqual({ acc: 10, step: 0 });
  });
});

describe("fit zoom (Ruling AD)", () => {
  const W = 896;
  it("fills the width left of the shop, fractional, within [1, 4]", () => {
    // 1280px：ショップの左にちょうど 896px
    expect(fitZoom(1280, 384, W)).toBe(1);
    // 利用者の画面（1760px）・1920px：はみ出しも余りもない
    expect(fitZoom(1760, 384, W)).toBeCloseTo(1376 / 896, 12);
    expect(fitZoom(1920, 384, W) * W).toBeCloseTo(1920 - 384, 9);
    // 1024px とスマホ（右の列なし）は下限の 1：世界は見える幅より広く、横に動かせる
    expect(FIT_MIN).toBe(1);
    expect(fitZoom(1024, 384, W)).toBe(1);
    expect(fitZoom(390, 0, W)).toBe(1);
    // とても広い画面は上限
    expect(fitZoom(8000, 384, W)).toBe(ZOOM_MAX);
    // 変な値でも壊れない
    expect(fitZoom(0, 384, W)).toBe(1);
    expect(fitZoom(Number.NaN, 0, W)).toBe(1);
    expect(fitZoom(1000, 2000, W)).toBe(1);
  });
  it("at the fit zoom the camera shows the world from the left edge to the shop", () => {
    const v = { w: 1760, h: 862 };
    const zoom = fitZoom(v.w, 384, W);
    const c = clampCamera({ x: 0, y: 0, zoom }, v, { w: W, h: 4000 }, 384);
    expect(screenToWorld(c, { x: 0, y: 0 }, v).x).toBeCloseTo(0, 9);
    expect(screenToWorld(c, { x: v.w - 384, y: 0 }, v).x).toBeCloseTo(W, 9);
  });
  it("adds the fit zoom as a stop and drops rungs too close to it", () => {
    expect(zoomStops(1)).toEqual([0.5, 1, 1.5, 2, 3, 4]);
    const f = 1376 / 896; // 1.536：1.5 は近すぎるので落とす
    expect(zoomStops(f)).toEqual([0.5, 1, f, 2, 3, 4]);
    const g = 1536 / 896; // 1.714：1.5 は落とし、2 は残す
    expect(zoomStops(g)).toEqual([0.5, 1, g, 2, 3, 4]);
    expect(zoomStops(2.5)).toEqual([0.5, 1, 1.5, 2, 2.5, 3, 4]);
    // 段を一つずつ動いて、合わせた拡大率を通る（戻ってこられる）
    const stops = zoomStops(f);
    expect(stepZoom(1, 1, stops)).toBe(f);
    expect(stepZoom(f, 1, stops)).toBe(2);
    expect(stepZoom(2, -1, stops)).toBe(f);
    expect(stepZoom(f, -1, stops)).toBe(1);
    expect(snapZoom(1.6, stops)).toBe(f);
    expect(snapZoom(1.45, stops)).toBe(f);
  });
  it("縮小を続けても途中で拡大に戻らない（いちばん小さい段で止まる）", () => {
    // 不具合：縮小を続けると、いちばん小さい段（0.5）の次にいきなり画面に合わせた倍率（1 など）へ戻っていた
    for (const f of [1, 1376 / 896, 2.5]) {
      const stops = zoomStops(f);
      let z = f;
      for (let i = 0; i < 10; i++) {
        const next = stepZoom(z, -1, stops);
        expect(next).toBeLessThanOrEqual(z);
        z = next;
      }
      expect(z).toBe(0.5);
    }
    // 拡大側の端も止まるだけ
    expect(stepZoom(4, 1, zoomStops(1))).toBe(4);
  });
});
