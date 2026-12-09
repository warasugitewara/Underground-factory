import { describe, it, expect } from "vite-plus/test";
import {
  clampCamera,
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
