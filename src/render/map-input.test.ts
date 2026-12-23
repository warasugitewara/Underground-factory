import { describe, expect, it, vi } from "vite-plus/test";
import { CameraControl } from "./camera-control";
import { bindMapInput } from "./map-input";

/** 画面の (10, 20) に置いた canvas の代わり（単体テストに DOM は無い）。 */
class FakeCanvas extends EventTarget {
  setPointerCapture = vi.fn();
  getBoundingClientRect() {
    return { left: 10, top: 20 };
  }
}

/** 世界 896px がちょうど 2 倍で収まる画面。はじめは世界の高さ 2000 を見ている。 */
function setup() {
  const canvas = new FakeCanvas();
  const camera = new CameraControl({ w: 1792, h: 800 }, () => ({ w: 896, h: 4000 }), 2000);
  const tap = vi.fn();
  const hover = vi.fn();
  const stop = bindMapInput(canvas as unknown as HTMLCanvasElement, camera, { tap, hover });
  /** 位置は canvas の左上からの px。返り値：既定の動きを止めたか。 */
  const fire = (type: string, x: number, y: number, init: Record<string, unknown> = {}) => {
    const e = new Event(type, { cancelable: true });
    const defaults = { pointerId: 1, pointerType: "mouse", button: 0 };
    canvas.dispatchEvent(
      Object.assign(e, { ...defaults, clientX: x + 10, clientY: y + 20, ...init }),
    );
    return e.defaultPrevented;
  };
  return { canvas, camera, tap, hover, stop, fire };
}
const finger = (pointerId: number) => ({ pointerId, pointerType: "touch" });

describe("bindMapInput", () => {
  it("動かさずに離すとタップ、動かすとドラッグ（位置は canvas の左上から）", () => {
    const { canvas, camera, tap, fire } = setup();
    fire("pointerdown", 300, 200);
    expect(canvas.setPointerCapture).toHaveBeenCalledWith(1);
    fire("pointerup", 302, 201);
    expect(tap.mock.calls).toEqual([[{ x: 302, y: 201 }]]);
    fire("pointerdown", 300, 200);
    fire("pointermove", 300, 100);
    fire("pointerup", 300, 60);
    expect(tap).toHaveBeenCalledTimes(1);
    expect(camera.snapshot().y).toBe(2000 + 140 / 2);
  });
  it("マウスの左以外のボタンは無視する", () => {
    const { canvas, camera, tap, fire } = setup();
    fire("pointerdown", 300, 200, { button: 2 });
    fire("pointermove", 300, 100);
    fire("pointerup", 300, 100, { button: 2 });
    expect(canvas.setPointerCapture).not.toHaveBeenCalled();
    expect(tap).not.toHaveBeenCalled();
    expect(camera.snapshot().y).toBe(2000);
  });
  it("ホバーはマウスだけ。押しているあいだは dragging、外へ出たら null", () => {
    const { hover, fire } = setup();
    fire("pointermove", 5, 6);
    fire("pointerdown", 5, 6);
    fire("pointermove", 50, 60);
    fire("pointerup", 50, 60);
    fire("pointerleave", -1, 60);
    expect(hover.mock.calls).toEqual([
      [{ x: 5, y: 6 }, false],
      [{ x: 50, y: 60 }, true],
      [{ x: 50, y: 60 }, false],
      [null, false],
    ]);
    hover.mockClear();
    for (const type of ["pointerdown", "pointermove", "pointerup", "pointerleave"])
      fire(type, 5, 6, finger(2));
    expect(hover).not.toHaveBeenCalled();
  });
  it("ピンチのあいだは連続で拡大し、指を 1 本離すと段にそろう。残りの指はタップにならない", () => {
    const { camera, tap, fire } = setup();
    fire("pointerdown", 800, 400, finger(1));
    fire("pointerdown", 1000, 400, finger(2));
    fire("pointermove", 1060, 400, finger(2));
    expect(camera.snapshot().zoom).toBe(2.6);
    fire("pointerup", 1060, 400, finger(2));
    expect(camera.snapshot().zoom).toBe(3);
    fire("pointerup", 800, 400, finger(1));
    expect(tap).not.toHaveBeenCalled();
    expect(camera.snapshot().zoom).toBe(3);
  });
  it("指を取り消されても、段にそろう", () => {
    const { camera, fire } = setup();
    fire("pointerdown", 800, 400, finger(1));
    fire("pointerdown", 1000, 400, finger(2));
    fire("pointermove", 1060, 400, finger(2));
    fire("pointercancel", 1060, 400, finger(2));
    expect(camera.snapshot().zoom).toBe(3);
  });
  it("ホイールは縦に動かす（行・ページ単位の量も px に直す）", () => {
    const { camera, fire } = setup();
    const wheel = { deltaMode: 0, deltaY: 100, ctrlKey: false };
    expect(fire("wheel", 0, 0, wheel)).toBe(true);
    expect(camera.snapshot().y).toBe(2050);
    fire("wheel", 0, 0, { ...wheel, deltaMode: 1, deltaY: 3 });
    expect(camera.snapshot().y).toBe(2050 + (3 * 16) / 2);
    fire("wheel", 0, 0, { ...wheel, deltaMode: 2, deltaY: 1 });
    expect(camera.snapshot().y).toBe(2050 + (3 * 16 + 800) / 2);
  });
  it("Ctrl＋ホイールは 1 ノッチで 1 段。細かい量は溜める", () => {
    const { camera, fire } = setup();
    const wheel = { deltaMode: 0, ctrlKey: true };
    fire("wheel", 896, 400, { ...wheel, deltaY: -120 });
    expect(camera.snapshot().zoom).toBe(3);
    fire("wheel", 896, 400, { ...wheel, deltaY: 30 });
    expect(camera.snapshot().zoom).toBe(3);
    fire("wheel", 896, 400, { ...wheel, deltaY: 30 });
    expect(camera.snapshot().zoom).toBe(2);
  });
  it("やめたら何も受け取らない", () => {
    const { camera, tap, hover, stop, fire } = setup();
    stop();
    fire("pointerdown", 5, 6);
    fire("pointermove", 50, 600);
    fire("pointerup", 50, 600);
    fire("pointerleave", 0, 0);
    expect(fire("wheel", 0, 0, { deltaMode: 0, deltaY: 100, ctrlKey: false })).toBe(false);
    expect(tap).not.toHaveBeenCalled();
    expect(hover).not.toHaveBeenCalled();
    expect(camera.snapshot().y).toBe(2000);
  });
});
