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

/**
 * 1 軸ぶん。endInset は画面の終わり側（右・下）でパネルに隠れる長さ（画面 px）。
 * 世界が見える部分（viewLen − endInset）に収まる軸は、start なら世界の端を画面の端にそろえ、
 * そうでなければ中央に置く。収まらなければ、世界の終わりがパネルの手前に来るところまで動かせる。
 */
function clampAxis(
  c: number,
  viewLen: number,
  zoom: number,
  worldLen: number,
  start: boolean,
  endInset = 0,
): number {
  const half = viewLen / 2 / zoom;
  if ((viewLen - endInset) / zoom >= worldLen) return start ? half : worldLen / 2;
  return Math.min(worldLen - (viewLen / 2 - endInset) / zoom, Math.max(half, c));
}

/**
 * 画面が世界からはみ出さないようにする。insetRight は画面の右で HUD（ショップと拡大縮小の列）に
 * 隠れる幅（画面 px）：世界の右端はその手前まで動かせる。世界が見える幅より狭いとき、横は左寄せ
 * （世界の左端を画面の左端に）、縦は中央。
 */
export function clampCamera(
  cam: Camera,
  view: View,
  world: { w: number; h: number },
  insetRight = 0,
): Camera {
  const zoom = clampZoom(cam.zoom);
  return {
    x: clampAxis(cam.x, view.w, zoom, world.w, true, Math.max(0, Math.min(view.w, insetRight))),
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

/**
 * 画面に合わせた拡大率（Ruling AD）の下限と上限。下限 1 は、1024px の PC とスマホでも文字と機械が
 * 読める大きさ（そのときは世界のほうが広く、横にドラッグして見る）。
 */
export const FIT_MIN = 1,
  FIT_MAX = ZOOM_MAX;

/**
 * 既定の拡大率：世界の幅が、見えている地図の幅（画面の幅 − 右のショップと列）にちょうど収まる倍率。
 * 小数になってよい。FIT_MIN..FIT_MAX に収める。
 */
export function fitZoom(viewW: number, insetRight: number, worldW: number): number {
  const avail = viewW - Math.max(0, insetRight);
  if (!(avail > 0) || !(worldW > 0)) return FIT_MIN;
  return Math.min(FIT_MAX, Math.max(FIT_MIN, avail / worldW));
}

/** 合わせた拡大率にこれより近い（比）段は、ほぼ同じ見た目なので段から外す。 */
const FIT_MERGE = 1.15;

/** ボタン・ホイール・ピンチの段：段（ZOOM_STEPS）に、画面に合わせた拡大率を加えたもの。 */
export function zoomStops(fit: number): number[] {
  const near = (s: number) => s !== fit && Math.abs(Math.log(s / fit)) < Math.log(FIT_MERGE);
  const out = ZOOM_STEPS.filter((s) => !near(s) && s !== fit) as number[];
  out.push(fit);
  return out.sort((a, b) => a - b);
}

/** いちばん近い段（比で測る）。 */
export function snapZoom(z: number, stops: readonly number[] = ZOOM_STEPS): number {
  let best: number = stops[0]!;
  for (const s of stops) {
    if (Math.abs(Math.log(s / z)) < Math.abs(Math.log(best / z))) best = s;
  }
  return best;
}

/**
 * dir の向きに 1 段。段の間にいるときは、その向きの次の段へ。拡大側の端ではそのまま。
 * fit を渡すと、いちばん小さい段からさらに縮小したときは fit（画面に合わせた倍率）へ戻る：
 * 「縮小を押し続ければ、いつでも元の見え方に戻れる」（ボタンとホイール）。
 */
export function stepZoom(
  z: number,
  dir: 1 | -1,
  stops: readonly number[] = ZOOM_STEPS,
  fit?: number,
): number {
  const eps = 1e-9;
  if (dir > 0) return stops.find((s) => s > z + eps) ?? stops[stops.length - 1]!;
  const lower = [...stops].reverse().find((s) => s < z - eps);
  if (lower !== undefined) return lower;
  return fit ?? stops[0]!;
}

/** ホイールの量を溜め、1 ノッチぶんで 1 段。step: +1 拡大 / -1 縮小 / 0 まだ。 */
export function wheelZoomStep(acc: number, deltaY: number): { acc: number; step: -1 | 0 | 1 } {
  const next = Math.sign(acc) === -Math.sign(deltaY) ? deltaY : acc + deltaY;
  if (next <= -WHEEL_NOTCH) return { acc: 0, step: 1 };
  if (next >= WHEEL_NOTCH) return { acc: 0, step: -1 };
  return { acc: next, step: 0 };
}
