import { describe, it, expect } from "vite-plus/test";
import { clampCamera, panBy, screenToWorld, zoomAt, centerOn, ZOOM_MIN, ZOOM_MAX } from "./camera";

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
  it("clampCamera centers when the world is smaller than the view", () => {
    const c = clampCamera({ x: 0, y: 0, zoom: 0.5 }, { w: 4000, h: 600 }, world);
    expect(c.x).toBe(world.w / 2);
    const cy = clampCamera({ x: 0, y: 0, zoom: 0.5 }, { w: 800, h: 9000 }, world);
    expect(cy.y).toBe(world.h / 2);
  });
  it("panBy moves the camera opposite to the drag, scaled by zoom", () => {
    expect(panBy({ x: 100, y: 100, zoom: 2 }, 20, -10)).toEqual({ x: 90, y: 105, zoom: 2 });
  });
  it("centerOn sets y only", () => {
    expect(centerOn({ x: 5, y: 6, zoom: 1 }, 77)).toEqual({ x: 5, y: 77, zoom: 1 });
  });
});
