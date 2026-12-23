import type { Rect } from "./world";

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
 * 1 軸ぶん。startInset・endInset は画面の始まり側（左・上）と終わり側（右・下）で HUD に隠れる長さ（画面 px）。
 * 世界が見える部分（viewLen − startInset − endInset）に収まる軸は、start なら世界の端を見える部分の端に
 * そろえ、そうでなければ見える部分の中央に置く。収まらなければ、世界の始まりは HUD のすぐ下（右）まで、
 * 世界の終わりは HUD の手前まで動かせる。
 */
function clampAxis(
  c: number,
  viewLen: number,
  zoom: number,
  worldLen: number,
  start: boolean,
  endInset = 0,
  startInset = 0,
): number {
  const lo = (viewLen / 2 - startInset) / zoom;
  const hi = worldLen - (viewLen / 2 - endInset) / zoom;
  if ((viewLen - startInset - endInset) / zoom >= worldLen)
    return start ? lo : worldLen / 2 - (startInset - endInset) / 2 / zoom;
  return Math.min(hi, Math.max(lo, c));
}

/**
 * 画面が世界からはみ出さないようにする。insetRight は画面の右で HUD（ショップと拡大縮小の列）に
 * 隠れる幅（画面 px）：世界の右端はその手前まで動かせる。insetTop は画面の上で HUD（お金の帯と
 * 効果チップ）に隠れる高さ（画面 px）：いちばん上まで動かすと、世界の上端（地上のやぐらの先）が
 * その下に来る。世界が見える幅より狭いとき、横は左寄せ（世界の左端を画面の左端に）、縦は見える部分の中央。
 */
export function clampCamera(
  cam: Camera,
  view: View,
  world: { w: number; h: number },
  insetRight = 0,
  insetTop = 0,
): Camera {
  const zoom = clampZoom(cam.zoom);
  const fit = (px: number, len: number) => Math.max(0, Math.min(len, px));
  const top = fit(insetTop, view.h);
  return {
    x: clampAxis(cam.x, view.w, zoom, world.w, true, fit(insetRight, view.w)),
    y: clampAxis(cam.y, view.h, zoom, world.h, false, 0, top),
    zoom,
  };
}

/**
 * 上の HUD の高さが oldTop → newTop に変わったときのカメラ。いちばん上（oldTop での上の端）から
 * 1px 以内にいたなら、newTop での上の端へ動かす（帯が2段に折り返して HUD が伸びても、地上が
 * HUD の下に隠れない。縮んだときも上の端に付いていく）。それ以外は newTop で収め直すだけ。
 */
export function followTopStop(
  cam: Camera,
  view: View,
  world: { w: number; h: number },
  insetRight: number,
  oldTop: number,
  newTop: number,
): Camera {
  const oldStop = clampCamera({ ...cam, y: -Infinity }, view, world, insetRight, oldTop);
  const atTop = Math.abs(cam.y - oldStop.y) * oldStop.zoom <= 1;
  return clampCamera(atTop ? { ...cam, y: -Infinity } : cam, view, world, insetRight, newTop);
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

/** screenToWorld の逆。 */
export function worldToScreen(cam: Camera, p: Pt, view: View): Pt {
  return {
    x: (p.x - cam.x) * cam.zoom + view.w / 2,
    y: (p.y - cam.y) * cam.zoom + view.h / 2,
  };
}

/** 画面に見えている世界の四角（margin だけ外へ広げる。世界 px）。 */
export function viewRect(cam: Camera, view: View, margin = 0): Rect {
  const w = view.w / cam.zoom;
  const h = view.h / cam.zoom;
  return {
    x: cam.x - w / 2 - margin,
    y: cam.y - h / 2 - margin,
    w: w + 2 * margin,
    h: h + 2 * margin,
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
 * dir の向きに 1 段。段の間にいるときは、その向きの次の段へ。両端ではそのまま止まる。
 * 縮小の端でも止まる（以前はいちばん小さい段からさらに縮小すると画面に合わせた倍率へ戻していたが、
 * 「縮小を続けるといきなり 1x に戻る」と不具合に見えたのでやめた。合わせた倍率は段に入っているので、
 * 拡大していけば通る）。
 */
export function stepZoom(z: number, dir: 1 | -1, stops: readonly number[] = ZOOM_STEPS): number {
  const eps = 1e-9;
  if (dir > 0) return stops.find((s) => s > z + eps) ?? stops[stops.length - 1]!;
  return [...stops].reverse().find((s) => s < z - eps) ?? stops[0]!;
}

/** ホイールの量を溜め、1 ノッチぶんで 1 段。step: +1 拡大 / -1 縮小 / 0 まだ。 */
export function wheelZoomStep(acc: number, deltaY: number): { acc: number; step: -1 | 0 | 1 } {
  const next = Math.sign(acc) === -Math.sign(deltaY) ? deltaY : acc + deltaY;
  if (next <= -WHEEL_NOTCH) return { acc: 0, step: 1 };
  if (next >= WHEEL_NOTCH) return { acc: 0, step: -1 };
  return { acc: next, step: 0 };
}
