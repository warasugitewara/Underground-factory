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

function clampAxis(c: number, viewLen: number, zoom: number, worldLen: number): number {
  const half = viewLen / 2 / zoom;
  if (half * 2 >= worldLen) return worldLen / 2;
  return Math.min(worldLen - half, Math.max(half, c));
}

export function clampCamera(cam: Camera, view: View, world: { w: number; h: number }): Camera {
  const zoom = clampZoom(cam.zoom);
  return {
    x: clampAxis(cam.x, view.w, zoom, world.w),
    y: clampAxis(cam.y, view.h, zoom, world.h),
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
