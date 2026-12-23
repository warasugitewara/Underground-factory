// 地図の canvas への入力（マウス・指・ホイール）を、カメラの動きとタップ・ホバーに振り分ける。
// ジェスチャの解釈は input.ts の純関数。
import { wheelZoomStep } from "./camera";
import type { CameraControl } from "./camera-control";
import { interpretWheel, PointerTracker, type Gesture } from "./input";

type Pt = { x: number; y: number };

/** 位置は canvas の左上からの画面 px。 */
export interface MapInputHandlers {
  /** 動かさずに離した（クリック・タップ）。 */
  tap(at: Pt): void;
  /** マウスが動いた（地図の外へ出たら null）。dragging：押しているあいだ。 */
  hover(at: Pt | null, dragging: boolean): void;
}

/** 入力を受け始める。返り値を呼ぶとやめる。 */
export function bindMapInput(
  canvas: HTMLCanvasElement,
  camera: CameraControl,
  on: MapInputHandlers,
): () => void {
  const tracker = new PointerTracker();
  let pinchAt: Pt | null = null;
  let wheelAcc = 0;

  const local = (e: MouseEvent): Pt => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const apply = (g: Gesture | null) => {
    if (g?.kind === "pan") camera.pan(g.dx, g.dy);
    else if (g?.kind === "tap") on.tap(g.at);
    else if (g?.kind === "zoom") {
      pinchAt = g.at;
      camera.pinch(g.factor, g.at);
    }
    // ピンチ中は連続で拡大縮小し、指を離したらいちばん近い段にそろえる
    if (pinchAt && tracker.active < 2) {
      camera.snap(pinchAt);
      pinchAt = null;
    }
  };
  const hover = (at: Pt | null) => on.hover(at, tracker.active > 0);

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    canvas.setPointerCapture?.(e.pointerId);
    const p = local(e);
    apply(tracker.down(e.pointerId, p.x, p.y));
  };
  const onMove = (e: PointerEvent) => {
    const p = local(e);
    apply(tracker.move(e.pointerId, p.x, p.y));
    if (e.pointerType === "mouse") hover(p);
  };
  const onUp = (e: PointerEvent) => {
    const p = local(e);
    apply(tracker.move(e.pointerId, p.x, p.y));
    apply(tracker.up(e.pointerId));
    if (e.pointerType === "mouse") hover(p);
  };
  const onCancel = (e: PointerEvent) => apply(tracker.cancel(e.pointerId));
  // タッチでは指を離すと pointerleave が来るので、タップで出した説明を消さないようにマウスだけ
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === "mouse") hover(null);
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? camera.view.h : 1;
    const p = local(e);
    const deltaY = e.deltaY * unit;
    const g = interpretWheel({ deltaY, ctrlKey: e.ctrlKey, x: p.x, y: p.y });
    if (g.kind !== "zoom") return apply(g);
    // Ctrl＋ホイールは 1 ノッチで 1 段
    const r = wheelZoomStep(wheelAcc, deltaY);
    wheelAcc = r.acc;
    if (r.step !== 0) camera.step(r.step, g.at);
  };

  const stop = new AbortController();
  const { signal } = stop;
  canvas.addEventListener("pointerdown", onDown, { signal });
  canvas.addEventListener("pointermove", onMove, { signal });
  canvas.addEventListener("pointerup", onUp, { signal });
  canvas.addEventListener("pointercancel", onCancel, { signal });
  canvas.addEventListener("pointerleave", onLeave, { signal });
  canvas.addEventListener("wheel", onWheel, { signal, passive: false });
  return () => stop.abort();
}
