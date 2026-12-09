import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { newGame } from "../core/state";
import { clampCamera } from "./camera";
import { feverViewHint, uncovered } from "./map-view";
import { viewRect } from "./scene-logic";
import { layoutWorld, type WorldLayout } from "./world";

describe("fever hint on the real 896px world", () => {
  it("never reaches under the shop and map controls, with the camera's right inset", () => {
    const s = newGame(0);
    s.depth = CONTENT.layers[1]!.startDepth + 30;
    const lay = layoutWorld(s, CONTENT);
    // PC の右は店と地図の操作に 376px 隠れる（main.ts の hudCover が測る幅）。カメラの余白は 384px
    for (const view of [
      { w: 1280, h: 800 },
      { w: 1024, h: 768 },
    ]) {
      for (const x of [0, 1e9]) {
        const world = { w: lay.width, h: lay.height };
        const cam = clampCamera({ x, y: 500, zoom: 1 }, view, world, 384);
        const cover = { top: 0, right: 376, bottom: 0, left: 0 };
        const hint = feverViewHint(lay, uncovered(viewRect(cam, view), cover, 1));
        expect(hint).not.toBeNull();
        // 鉱脈の右端（世界 px）を画面に直すと、隠れている部分より左
        const rightScreen = (hint!.u1 * lay.width - cam.x) * cam.zoom + view.w / 2;
        expect(rightScreen).toBeLessThanOrEqual(view.w - 376);
        expect(hint!.u0).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

const layout = (frontierY: number, unlocked: boolean[]): WorldLayout => ({
  width: 1000,
  height: 1000,
  surface: { x: 0, y: 0, w: 1000, h: 100 },
  layers: unlocked.map((u, i) => ({
    id: `l${i}`,
    rect: { x: 0, y: 100 + i * 200, w: 1000, h: 200 },
    unlocked: u,
  })),
  shaftX: 50,
  frontierY,
  digFace: { x: 0, y: 0, w: 0, h: 0 },
  digChamber: { x: 0, y: 0, w: 0, h: 0 },
  slots: new Map(),
  overflow: [],
});

describe("feverViewHint", () => {
  it("見えている範囲を、層の中の割合に直す（端は inset だけ内側）", () => {
    const h = feverViewHint(layout(900, [true, true, true]), { x: 100, y: 150, w: 400, h: 200 }, 0);
    expect(h).not.toBeNull();
    expect(h!.u0).toBeCloseTo(0.1);
    expect(h!.u1).toBeCloseTo(0.5);
    expect(h!.layers).toEqual([
      { layer: "l0", v0: 0.25, v1: 1 },
      { layer: "l1", v0: 0, v1: 0.25 },
    ]);
  });

  it("最前線より下と、まだ掘っていない層は使わない", () => {
    // 最前線は l1 の真ん中。l2 は未解放
    const h = feverViewHint(layout(400, [true, true, false]), { x: 0, y: 100, w: 1000, h: 800 }, 0);
    expect(h!.layers).toEqual([
      { layer: "l0", v0: 0, v1: 1 },
      { layer: "l1", v0: 0, v1: 0.5 },
    ]);
  });

  it("inset で画面の端を避ける", () => {
    const h = feverViewHint(layout(900, [true, true]), { x: 0, y: 100, w: 1000, h: 200 }, 50);
    expect(h!.u0).toBeCloseTo(0.05);
    expect(h!.u1).toBeCloseTo(0.95);
    expect(h!.layers).toEqual([{ layer: "l0", v0: 0.25, v1: 0.75 }]);
  });

  it("掘った範囲が見えていなければ null（地上だけ・最前線より下だけ）", () => {
    expect(feverViewHint(layout(900, [true]), { x: 0, y: 0, w: 1000, h: 90 }, 0)).toBeNull();
    expect(
      feverViewHint(layout(300, [true, true]), { x: 0, y: 400, w: 1000, h: 100 }, 0),
    ).toBeNull();
    expect(feverViewHint(layout(900, [true]), { x: 0, y: 100, w: 60, h: 100 }, 40)).toBeNull();
  });
});

describe("uncovered", () => {
  it("HUD に隠れた端を、ズームに合わせて世界の幅に直して除く", () => {
    const r = uncovered(
      { x: 100, y: 200, w: 640, h: 400 },
      { top: 60, right: 320, bottom: 100, left: 0 },
      2,
    );
    expect(r).toEqual({ x: 100, y: 230, w: 480, h: 320 });
  });

  it("隠れた幅が画面より大きくても幅は 0 で止まる", () => {
    const r = uncovered(
      { x: 0, y: 0, w: 100, h: 100 },
      { top: 0, right: 300, bottom: 0, left: 0 },
      1,
    );
    expect(r.w).toBe(0);
  });
});
