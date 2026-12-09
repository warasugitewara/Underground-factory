import { describe, it, expect } from "vite-plus/test";
import {
  interpretPointers,
  interpretWheel,
  PointerTracker,
  TAP_SLOP,
  type PointerSnapshot,
  type TrackedPointer,
} from "./input";

const ptr = (id: number, x: number, y: number, sx = x, sy = y): TrackedPointer => ({
  id,
  x,
  y,
  startX: sx,
  startY: sy,
});
const snap = (pointers: TrackedPointer[], travel = 0, multi = false): PointerSnapshot => ({
  pointers,
  travel,
  multi,
});

describe("interpretWheel", () => {
  it("wheel without ctrl pans vertically, with ctrl zooms", () => {
    const down = interpretWheel({ deltaY: 120, ctrlKey: false, x: 10, y: 20 });
    expect(down).toEqual({ kind: "pan", dx: 0, dy: -120 });

    const zin = interpretWheel({ deltaY: -100, ctrlKey: true, x: 300, y: 200 });
    expect(zin.kind).toBe("zoom");
    if (zin.kind !== "zoom") return;
    expect(zin.factor).toBeGreaterThan(1);
    expect(zin.at).toEqual({ x: 300, y: 200 });

    const zout = interpretWheel({ deltaY: 100, ctrlKey: true, x: 0, y: 0 });
    if (zout.kind !== "zoom") throw new Error("expected zoom");
    expect(zout.factor).toBeLessThan(1);
    expect(zout.factor * zin.factor).toBeCloseTo(1, 9);
  });
});

describe("interpretPointers", () => {
  it("two-pointer spread zooms in around the midpoint", () => {
    const prev = snap([ptr(1, 100, 100), ptr(2, 200, 100)], 0, true);
    const next = snap([ptr(1, 50, 100), ptr(2, 250, 100)], 0, true);
    const g = interpretPointers(prev, next);
    expect(g).not.toBeNull();
    if (!g || g.kind !== "zoom") throw new Error("expected zoom");
    expect(g.factor).toBeCloseTo(2, 9);
    expect(g.at).toEqual({ x: 150, y: 100 });

    const pinchIn = interpretPointers(next, prev);
    if (!pinchIn || pinchIn.kind !== "zoom") throw new Error("expected zoom");
    expect(pinchIn.factor).toBeCloseTo(0.5, 9);
  });

  it("short press without movement is a tap, drag is a pan", () => {
    // 押して 3px だけ動いて離す → tap
    const pressed = snap([ptr(1, 103, 50, 100, 50)], 3);
    expect(interpretPointers(snap([ptr(1, 100, 50)]), pressed)).toBeNull();
    expect(interpretPointers(pressed, snap([], 3))).toEqual({ kind: "tap", at: { x: 103, y: 50 } });

    // しきい値を越えた最初の移動は、押した位置からの差を丸ごと pan にする
    const crossed = snap([ptr(1, 110, 58, 100, 50)], Math.hypot(10, 8));
    expect(interpretPointers(pressed, crossed)).toEqual({ kind: "pan", dx: 10, dy: 8 });
    // 以降は前回からの差
    const more = snap([ptr(1, 130, 60, 100, 50)], Math.hypot(30, 10));
    expect(interpretPointers(crossed, more)).toEqual({ kind: "pan", dx: 20, dy: 2 });
    // ドラッグ後に離しても tap ではない
    expect(interpretPointers(more, snap([], more.travel))).toBeNull();
  });

  it("lifting the last finger after a pinch is not a tap", () => {
    const one = snap([ptr(2, 200, 100)], 0, true);
    expect(interpretPointers(one, snap([], 0, true))).toBeNull();
  });
});

describe("PointerTracker", () => {
  it("turns pointer events into tap, pan and pinch gestures", () => {
    const t = new PointerTracker();
    expect(t.down(1, 10, 10)).toBeNull();
    expect(t.move(1, 12, 11)).toBeNull();
    expect(t.up(1)).toEqual({ kind: "tap", at: { x: 12, y: 11 } });

    t.down(1, 0, 0);
    expect(t.move(1, TAP_SLOP + 4, 0)).toEqual({ kind: "pan", dx: TAP_SLOP + 4, dy: 0 });
    expect(t.move(1, TAP_SLOP + 1, 0)).toEqual({ kind: "pan", dx: -3, dy: 0 });
    expect(t.up(1)).toBeNull();

    t.down(1, 100, 100);
    t.down(2, 200, 100);
    const z = t.move(2, 300, 100);
    if (!z || z.kind !== "zoom") throw new Error("expected zoom");
    expect(z.factor).toBeCloseTo(2, 9);
    expect(z.at).toEqual({ x: 200, y: 100 });
    expect(t.up(2)).toBeNull();
    expect(t.up(1)).toBeNull();
    // 次のジェスチャは新しく始まる
    t.down(3, 5, 5);
    expect(t.up(3)).toEqual({ kind: "tap", at: { x: 5, y: 5 } });
  });

  it("ignores moves of unknown pointers and cancel ends without a tap", () => {
    const t = new PointerTracker();
    expect(t.move(9, 1, 1)).toBeNull();
    t.down(1, 0, 0);
    expect(t.cancel(1)).toBeNull();
    expect(t.up(1)).toBeNull();
  });
});
