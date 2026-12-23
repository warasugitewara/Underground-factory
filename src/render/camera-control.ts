// 地図のカメラの持ち主：カメラ・画面の大きさ・HUD に隠れる幅・「画面に合わせる」をまとめて持ち、動いたら知らせる。
// 位置の計算は camera.ts の純関数。DOM にも pixi にも依存しない（絵への反映は scene.ts）。
import {
  centerOn,
  clampCamera,
  fitZoom,
  followTopStop,
  panBy,
  screenToWorld,
  snapZoom,
  stepZoom,
  viewRect,
  worldToScreen,
  zoomAt,
  zoomStops,
  type Camera,
} from "./camera";
import { uncovered, type ScreenCover } from "./map-view";
import type { Rect } from "./world";

type Pt = { x: number; y: number };
type Size = { w: number; h: number };
type CameraListener = (cam: Camera, view: Size) => void;

export class CameraControl {
  private cam: Camera;
  private insetRightPx = 0;
  /** 上に浮かぶお金の帯と効果チップに隠れる高さ（画面 px）。 */
  private insetTopPx = 0;
  /** 手で拡大縮小するまでは、画面の大きさが変わるたびに拡大率を合わせ直す。 */
  private autoFit = true;
  private readonly listeners = new Set<CameraListener>();

  /**
   * screen：画面の大きさ（CSS px）。world：いまの世界の大きさ（高さは深さとともに変わるので、そのつど聞く）。
   * startY：はじめに見る高さ（世界 px）。
   */
  constructor(
    private screen: Size,
    private readonly world: () => Size,
    startY: number,
  ) {
    this.cam = clampCamera({ x: 0, y: startY, zoom: this.fit }, screen, world());
  }

  /** いまのカメラの写し。 */
  snapshot(): Camera {
    return { ...this.cam };
  }
  /** 画面の大きさ（CSS px）。 */
  get view(): Readonly<Size> {
    return this.screen;
  }
  /** 右に浮かぶショップなどに隠れる幅（画面 px）。 */
  get insetRight(): number {
    return this.insetRightPx;
  }
  /**
   * 動いたら（画面や HUD の大きさが変わったときも）呼ぶ。登録した順に呼び、登録した時点の状態でも 1 回呼ぶ
   * （ミニマップの初期表示のため）。返り値で登録をやめる。
   */
  onChange(cb: CameraListener): () => void {
    this.listeners.add(cb);
    cb({ ...this.cam }, { ...this.screen });
    return () => this.listeners.delete(cb);
  }
  clearListeners(): void {
    this.listeners.clear();
  }

  // ---- 画面と世界の座標 ----
  toWorld(p: Pt): Pt {
    return screenToWorld(this.cam, p, this.screen);
  }
  readonly toScreen = (p: Pt): Pt => worldToScreen(this.cam, p, this.screen);
  /** 画面に見えている世界の四角（margin だけ外へ広げる）。 */
  visible(margin = 0): Rect {
    return viewRect(this.cam, this.screen, margin);
  }
  /** 画面に見えている世界の四角から、画面の端の cover に隠れるところを除く。 */
  uncovered(cover: ScreenCover): Rect {
    return uncovered(this.visible(), cover, this.cam.zoom);
  }

  // ---- 動かす ----
  /** 画面の px だけ内容を動かす（ドラッグ・ホイール）。 */
  pan(dx: number, dy: number): void {
    this.set(panBy(this.cam, dx, dy));
  }
  /** 世界の高さ y を画面の中央に。x も渡せば横も。 */
  lookAt(y: number, x = this.cam.x): void {
    this.set({ ...centerOn(this.cam, y), x });
  }
  /** 段を 1 つ動かす（1 で拡大、-1 で縮小）。at（画面座標、省くと中央）の下の点は動かさない。 */
  step(dir: 1 | -1, at: Pt = { x: this.screen.w / 2, y: this.screen.h / 2 }): void {
    this.zoomTo(stepZoom(this.cam.zoom, dir, this.stops()), at);
  }
  /** ピンチ中：段にそろえず、連続で拡大縮小する。指を離したら snap でそろえる。 */
  pinch(factor: number, at: Pt): void {
    this.autoFit = false;
    this.set(zoomAt(this.cam, factor, at, this.screen));
  }
  /** いちばん近い段にそろえる。 */
  snap(at: Pt): void {
    this.zoomTo(snapZoom(this.cam.zoom, this.stops()), at);
  }
  /** 毎フレーム：世界の大きさが変わっていたら収め直す（変わらなければ何も知らせない）。 */
  settle(): void {
    this.set(this.cam);
  }

  // ---- 画面と HUD の大きさ ----
  resize(screen: Size): void {
    this.screen = screen;
    this.refit();
  }
  setInsetRight(px: number): void {
    if (px === this.insetRightPx) return;
    this.insetRightPx = px;
    this.refit();
  }
  setInsetTop(px: number): void {
    if (px === this.insetTopPx) return;
    // いちばん上にいたら、新しい高さでもいちばん上に（伸びた HUD の下に地上を出す）
    const next = followTopStop(
      this.cam,
      this.screen,
      this.world(),
      this.insetRightPx,
      this.insetTopPx,
      px,
    );
    this.insetTopPx = px;
    this.set(next, true);
  }

  /** 既定の拡大率は「画面に合わせる」（Ruling AD）：世界の幅が、ショップの左の見えている幅にちょうど収まる。 */
  private get fit(): number {
    return fitZoom(this.screen.w, this.insetRightPx, this.world().w);
  }
  /** 拡大率の段（ZOOM_STEPS と、画面に合わせた倍率）。 */
  private stops(): number[] {
    return zoomStops(this.fit);
  }
  /** 画面の大きさ・右の HUD の幅が変わったとき：手で拡大縮小していなければ、拡大率を合わせ直す。 */
  private refit(): void {
    this.set(this.autoFit ? { ...this.cam, zoom: this.fit } : this.cam, true);
  }
  /**
   * 拡大率を段の値 z ちょうどにする。at（画面座標）の下の点は動かさない。合わせた倍率に戻ったら、
   * また画面の大きさに合わせて付いていく。
   */
  private zoomTo(z: number, at: Pt): void {
    this.autoFit = Math.abs(z - this.fit) < 1e-9;
    this.set({ ...zoomAt(this.cam, z / this.cam.zoom, at, this.screen), zoom: z });
  }
  /** 世界からはみ出さないように収めて置く。変わったとき（force ならいつも）だけ知らせる。 */
  private set(next: Camera, force = false): void {
    const { x, y, zoom } = this.cam;
    this.cam = clampCamera(next, this.screen, this.world(), this.insetRightPx, this.insetTopPx);
    const moved = this.cam.x !== x || this.cam.y !== y || this.cam.zoom !== zoom;
    if (!moved && !force) return;
    const cam = { ...this.cam };
    const view = { ...this.screen };
    for (const cb of this.listeners) cb(cam, view);
  }
}
