import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { newGame } from "../core/state";
import { clampCamera } from "./camera";
import { FEVER_FALLBACK_U, updateFever } from "../core/fever";
import { seededRng } from "../core/game";
import { feverViewHint, SPOT_CLEARANCE, uncovered } from "./map-view";
import { viewRect } from "./scene-logic";
import { layoutWorld, type Rect, type WorldLayout } from "./world";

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
    reach: "none" as const,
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

const grow = (r: Rect, m: number): Rect => ({
  x: r.x - m,
  y: r.y - m,
  w: r.w + 2 * m,
  h: r.h + 2 * m,
});
const inRect = (r: Rect, p: { x: number; y: number }) =>
  p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

describe("fever spots stay off the dig face and its chamber", () => {
  it("the hint lists the face and chamber (plus clearance) as boxes to avoid", () => {
    const lay = layout(500, [true, true]);
    lay.digFace = { x: 0, y: 400, w: 200, h: 100 };
    lay.digChamber = { x: 0, y: 340, w: 200, h: 60 };
    const h = feverViewHint(lay, { x: 0, y: 100, w: 1000, h: 900 }, 0)!;
    const m = SPOT_CLEARANCE;
    // l1 は y 300〜500。部屋と岩（340〜500）に余白を足すと 300〜500 を覆う
    expect(h.avoid).toEqual([
      { layer: "l1", u0: 0, u1: (200 + m) / 1000, v0: Math.max(0, (340 - m - 300) / 200), v1: 1 },
    ]);
  });

  it("on the real world, spawned spots never touch the face or chamber (hint and fallback)", () => {
    const rng = seededRng(21);
    for (const depth of [0, 20, 49, 60, 140, 300, 1300]) {
      const s = newGame(0);
      s.depth = depth;
      const lay = layoutWorld(s, CONTENT);
      const keepOut = [grow(lay.digFace, SPOT_CLEARANCE), grow(lay.digChamber, SPOT_CLEARANCE)];
      // 世界ぜんぶが見えているとき（ヒントあり）と、見えていないとき（ヒントなし）
      const whole = { x: 0, y: 0, w: lay.width, h: lay.height };
      for (const view of [() => feverViewHint(lay, whole), undefined]) {
        for (let i = 0; i < 300; i++) {
          s.fever.spot = null;
          s.fever.nextSpawnAt = s.now;
          updateFever(s, CONTENT, rng, view);
          const sp = s.fever.spot!;
          const r = lay.layers.find((l) => l.id === sp.layer)!.rect;
          const p = { x: r.x + sp.u * r.w, y: r.y + sp.v * r.h };
          for (const k of keepOut)
            expect(inRect(k, p), `${depth} ${sp.layer} ${p.x},${p.y}`).toBe(false);
        }
      }
    }
  });

  it("the fallback's u range starts right of the face and chamber", () => {
    const lay = layoutWorld(newGame(0), CONTENT);
    const right = Math.max(lay.digFace.x + lay.digFace.w, lay.digChamber.x + lay.digChamber.w);
    expect(FEVER_FALLBACK_U[0] * lay.width).toBeGreaterThanOrEqual(right + SPOT_CLEARANCE);
  });
});
