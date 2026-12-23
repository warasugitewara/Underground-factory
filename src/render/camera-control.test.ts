import { describe, expect, it } from "vite-plus/test";
import { screenToWorld, ZOOM_STEPS, type Camera } from "./camera";
import { CameraControl } from "./camera-control";

/** 世界 896px がちょうど 2 倍で収まる画面（合わせた倍率 2。段は 0.5・1・1.5・2・3・4）。 */
const VIEW = { w: 1792, h: 800 };
const FRONTIER = 2000;

function setup(view = VIEW) {
  const world = { w: 896, h: 4000 };
  const camera = new CameraControl(view, () => world, FRONTIER);
  const seen: Array<{ cam: Camera; view: { w: number; h: number } }> = [];
  camera.onChange((cam, v) => seen.push({ cam, view: v }));
  seen.length = 0; // 登録した時点の 1 回は別に確かめる
  return { camera, world, seen };
}
const zoomOf = (camera: CameraControl) => camera.snapshot().zoom;

describe("CameraControl：はじめの位置と知らせ方", () => {
  it("はじめは画面に合わせた倍率で、世界の左端と前線を見る", () => {
    const { camera } = setup();
    expect(camera.snapshot()).toEqual({ x: 448, y: FRONTIER, zoom: 2 });
  });
  it("登録したときに 1 回、そのあとは動いたときだけ、登録した順に知らせる", () => {
    const { camera } = setup();
    const calls: string[] = [];
    camera.onChange((cam, view) => calls.push(`a ${cam.y} ${view.w}`));
    const stop = camera.onChange((cam) => calls.push(`b ${cam.y}`));
    expect(calls).toEqual(["a 2000 1792", "b 2000"]);
    calls.length = 0;
    camera.pan(0, 0);
    camera.settle();
    expect(calls).toEqual([]);
    camera.pan(0, -100);
    expect(calls).toEqual(["a 2050 1792", "b 2050"]);
    calls.length = 0;
    stop();
    camera.pan(0, -100);
    expect(calls).toEqual(["a 2100 1792"]);
    calls.length = 0;
    camera.clearListeners();
    camera.pan(0, -100);
    expect(calls).toEqual([]);
  });
  it("渡したカメラを書きかえられても、持っているカメラは変わらない", () => {
    const { camera } = setup();
    camera.onChange((cam, view) => {
      cam.x = -1;
      view.w = -1;
    });
    camera.snapshot().y = -1;
    camera.pan(0, -100);
    expect(camera.snapshot()).toEqual({ x: 448, y: 2050, zoom: 2 });
    expect(camera.view).toEqual(VIEW);
  });
  it("世界が縮んだら settle で収め直して知らせる", () => {
    const { camera, world, seen } = setup();
    camera.lookAt(3800);
    seen.length = 0;
    world.h = 3000;
    camera.settle();
    // 画面の下端（高さ 800px の半分 ÷ 2 倍 = 200）が世界の下端に来る
    expect(seen.map((s) => s.cam.y)).toEqual([2800]);
  });
});

describe("CameraControl：画面に合わせる（Ruling AD）", () => {
  it("手で拡大縮小するまでは、画面と右の HUD の幅に合わせ直す", () => {
    const { camera, seen } = setup();
    camera.resize({ w: 1344, h: 800 });
    expect(zoomOf(camera)).toBe(1.5);
    camera.setInsetRight(224);
    expect(zoomOf(camera)).toBe(1.25);
    expect(camera.insetRight).toBe(224);
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual({ cam: camera.snapshot(), view: { w: 1344, h: 800 } });
  });
  it("手で変えたら付いていかず、合わせた倍率の段に戻ると、また付いていく", () => {
    const { camera } = setup();
    camera.step(1);
    expect(zoomOf(camera)).toBe(3);
    camera.resize({ w: 1344, h: 800 });
    expect(zoomOf(camera)).toBe(3);
    // 1344px に合わせた倍率は 1.5（段 2 → 1.5 と戻る）
    camera.step(-1);
    camera.step(-1);
    expect(zoomOf(camera)).toBe(1.5);
    camera.resize({ w: 1120, h: 800 });
    expect(zoomOf(camera)).toBe(1.25);
  });
  it("大きさが変わったら、カメラが同じでも知らせる（同じ幅を 2 度知らされたら何もしない）", () => {
    const { camera, seen } = setup();
    camera.resize({ ...VIEW });
    expect(seen).toHaveLength(1);
    camera.setInsetTop(40);
    expect(seen).toHaveLength(2);
    camera.setInsetTop(40);
    camera.setInsetRight(0);
    expect(seen).toHaveLength(2);
  });
});

describe("CameraControl：動かす", () => {
  it("段は 1 つずつ動き、両端で止まる。at の下の点は動かない", () => {
    const { camera } = setup();
    const at = { x: 300, y: 500 };
    const before = camera.toWorld(at);
    camera.step(1, at);
    expect(zoomOf(camera)).toBe(3);
    const after = camera.toWorld(at);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
    for (let i = 0; i < 9; i++) camera.step(1);
    expect(zoomOf(camera)).toBe(ZOOM_STEPS.at(-1));
    for (let i = 0; i < 9; i++) camera.step(-1);
    expect(zoomOf(camera)).toBe(ZOOM_STEPS[0]);
  });
  it("ピンチのあいだは段にそろえず、離すといちばん近い段にそろえる", () => {
    const { camera } = setup();
    const at = { x: 896, y: 400 };
    camera.pinch(1.3, at);
    expect(zoomOf(camera)).toBe(2.6);
    // ピンチの途中で画面の大きさが変わっても、手で変えた倍率のまま
    camera.resize({ ...VIEW, h: 700 });
    expect(zoomOf(camera)).toBe(2.6);
    camera.snap(at);
    expect(zoomOf(camera)).toBe(3);
  });
  it("lookAt は高さだけ、または横も動かし、世界の外へは出ない", () => {
    const { camera } = setup();
    camera.step(1);
    camera.lookAt(1000, 500);
    expect(camera.snapshot()).toEqual({ x: 500, y: 1000, zoom: 3 });
    camera.lookAt(1200);
    expect(camera.snapshot()).toEqual({ x: 500, y: 1200, zoom: 3 });
    camera.lookAt(-500, -500);
    expect(camera.toScreen({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });
  it("いちばん上にいるときに上の HUD が伸び縮みしたら、いちばん上に付いていく", () => {
    const { camera } = setup();
    camera.lookAt(0);
    camera.setInsetTop(56);
    expect(camera.toScreen({ x: 0, y: 0 }).y).toBe(56);
    camera.setInsetTop(40);
    expect(camera.toScreen({ x: 0, y: 0 }).y).toBe(40);
    // 上端から離れていたら、そのまま
    camera.lookAt(FRONTIER);
    camera.setInsetTop(80);
    expect(camera.snapshot().y).toBe(FRONTIER);
  });
});

describe("CameraControl：座標", () => {
  it("toScreen と toWorld は逆。画面の中央がカメラの位置", () => {
    const { camera } = setup();
    camera.pinch(1.37, { x: 10, y: 20 });
    const cam = camera.snapshot();
    expect(camera.toWorld({ x: VIEW.w / 2, y: VIEW.h / 2 })).toEqual({ x: cam.x, y: cam.y });
    const p = { x: 123.4, y: 567.8 };
    expect(camera.toWorld(p)).toEqual(screenToWorld(cam, p, VIEW));
    const back = camera.toScreen(camera.toWorld(p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });
  it("見えている四角は margin で広がり、HUD に隠れた端は拡大率に合わせて除く", () => {
    const { camera } = setup();
    expect(camera.visible()).toEqual({ x: 0, y: 1800, w: 896, h: 400 });
    expect(camera.visible(32)).toEqual({ x: -32, y: 1768, w: 960, h: 464 });
    expect(camera.uncovered({ top: 20, right: 100, bottom: 40, left: 0 })).toEqual({
      x: 0,
      y: 1810,
      w: 846,
      h: 370,
    });
  });
  it("toScreen は取り出して渡しても使える（演出の数字の置き場所）", () => {
    const { toScreen } = setup().camera;
    expect(toScreen({ x: 448, y: FRONTIER })).toEqual({ x: 896, y: 400 });
  });
});
