export interface Camera {
  x: number;
  y: number;
  zoom: number;
} // 画面中央が見ているワールド座標
export const ZOOM_MIN = 0.5,
  ZOOM_MAX = 4;

type View = { w: number; h: number };
type Pt = { x: number; y: number };

const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** 世界が画面より小さい軸は、start なら世界の端を画面の端にそろえ、そうでなければ中央に置く。 */
function clampAxis(
  c: number,
  viewLen: number,
  zoom: number,
  worldLen: number,
  start: boolean,
): number {
  const half = viewLen / 2 / zoom;
  if (half * 2 >= worldLen) return start ? half : worldLen / 2;
  return Math.min(worldLen - half, Math.max(half, c));
}

/**
 * 画面が世界からはみ出さないようにする。世界が画面より狭いとき、横は左寄せ
 * （ショップは右に浮かぶので、世界の左端を画面の左端に）、縦は中央。
 */
export function clampCamera(cam: Camera, view: View, world: { w: number; h: number }): Camera {
  const zoom = clampZoom(cam.zoom);
  return {
    x: clampAxis(cam.x, view.w, zoom, world.w, true),
    y: clampAxis(cam.y, view.h, zoom, world.h, false),
    zoom,
  };
}

/** ドラッグ量(画面px)だけ内容を動かす（カメラは逆方向へ）。 */
export function panBy(cam: Camera, dxScreen: number, dyScreen: number): Camera {
  return { ...cam, x: cam.x - dxScreen / cam.zoom, y: cam.y - dyScreen / cam.zoom };
}

export function screenToWorld(cam: Camera, p: Pt, view: View): Pt {
  return {
    x: cam.x + (p.x - view.w / 2) / cam.zoom,
    y: cam.y + (p.y - view.h / 2) / cam.zoom,
  };
}

export function zoomAt(cam: Camera, factor: number, screenPt: Pt, view: View): Camera {
  const w = screenToWorld(cam, screenPt, view);
  const zoom = clampZoom(cam.zoom * factor);
  return {
    x: w.x - (screenPt.x - view.w / 2) / zoom,
    y: w.y - (screenPt.y - view.h / 2) / zoom,
    zoom,
  };
}

export function centerOn(cam: Camera, worldY: number): Camera {
  return { ...cam, y: worldY };
}

/**
 * 拡大率の段。スプライトは 2 倍で描くので、どの段でも「画面上の 1 ドット＝整数 px」になる
 * （0.5→1px、1→2px、1.5→3px、2→4px、3→6px、4→8px）。
 */
export const ZOOM_STEPS = [0.5, 1, 1.5, 2, 3, 4] as const;
/** Ctrl＋ホイールの 1 段ぶんの量（マウスの 1 ノッチ。トラックパッドの細かい量は溜めて使う）。 */
export const WHEEL_NOTCH = 50;

/** いちばん近い段（比で測る）。 */
export function snapZoom(z: number): number {
  let best: number = ZOOM_STEPS[0];
  for (const s of ZOOM_STEPS) {
    if (Math.abs(Math.log(s / z)) < Math.abs(Math.log(best / z))) best = s;
  }
  return best;
}

/** dir の向きに 1 段。段の間にいるときは、その向きの次の段へ。 */
export function stepZoom(z: number, dir: 1 | -1): number {
  const eps = 1e-9;
  if (dir > 0) return ZOOM_STEPS.find((s) => s > z + eps) ?? ZOOM_MAX;
  return [...ZOOM_STEPS].reverse().find((s) => s < z - eps) ?? ZOOM_MIN;
}

/** ホイールの量を溜め、1 ノッチぶんで 1 段。step: +1 拡大 / -1 縮小 / 0 まだ。 */
export function wheelZoomStep(acc: number, deltaY: number): { acc: number; step: -1 | 0 | 1 } {
  const next = Math.sign(acc) === -Math.sign(deltaY) ? deltaY : acc + deltaY;
  if (next <= -WHEEL_NOTCH) return { acc: 0, step: 1 };
  if (next >= WHEEL_NOTCH) return { acc: 0, step: -1 };
  return { acc: next, step: 0 };
}
