// 全画面の工場マップ（PixiJS）。描画の部品を組み立て、カメラと入力をつなぐ。
import { Application, Container, TextureSource, type Ticker } from "pixi.js";
import type { Content } from "../content/types";
import { clockOf } from "../core/daytime";
import { activeSeason } from "../core/season";
import { CameraControl } from "./camera-control";
import { DigHintView } from "./dig-hint-view";
import { HouseHintView } from "./house-hint-view";
import { LiveRates } from "./live-rates";
import { bindMapInput } from "./map-input";
import { MapTargets } from "./map-targets";
import { feverViewHint, type GameLike, type MapView, type ScreenCover } from "./map-view";
import { CatView, FeverSpotView } from "./scene-actors";
import { Flow } from "./scene-flow";
import { Fx } from "./scene-fx";
import { Machines } from "./scene-machines";
import { Terrain } from "./scene-terrain";
import { SpriteTextures } from "./textures";
import { depthToY, LiveLayout, SHAFT_X } from "./world";
import { WormsView } from "./worms-view";

const BACKGROUND = 0x17140f;

/**
 * まだ着いていない層の「？？？ 50m」を置かない画面の端（画面 px）。右はショップと地図の操作（PC は
 * insetRight）、スマホでも地図の操作の列（44px＋余白）は避ける。下は閉じたシートのタブと猫の顔。
 */
const labelCover = (insetRight: number): ScreenCover => ({
  top: 0,
  right: Math.max(insetRight, 64),
  bottom: 96,
  left: 0,
});

/** 画面の密度（2 より上は 2 として描く：重くなりすぎないように）。 */
const deviceRatio = () => Math.min(2, window.devicePixelRatio || 1);

/** 端末の設定（途中で変わることがあるので、使うたびに聞く）。 */
const media = (query: string) => {
  const m = window.matchMedia?.(query);
  return () => !!m?.matches;
};

async function fontsReady(): Promise<void> {
  const fonts = document.fonts;
  if (!fonts) return;
  const timeout = new Promise<void>((r) => setTimeout(r, 2000));
  await Promise.race([fonts.load('16px "DotGothic16"').then(() => undefined), timeout]).catch(
    () => undefined,
  );
}

/** 描く土台（pixi の Application と canvas）を用意して、host に置く。 */
async function startApp(host: HTMLElement): Promise<Application> {
  TextureSource.defaultOptions.scaleMode = "nearest";
  await fontsReady();

  const app = new Application();
  await app.init({
    // Pixi の ticker は自分では回さない。main の1本のループが render(now) で1フレームずつ進める
    autoStart: false,
    antialias: false,
    resizeTo: host,
    background: BACKGROUND,
    roundPixels: true,
    autoDensity: true,
    resolution: deviceRatio(),
  });
  app.canvas.style.display = "block";
  app.canvas.style.touchAction = "none";
  host.appendChild(app.canvas);
  return app;
}

/**
 * 通しテスト用：canvas の中は DOM から見えないので、描いているものを data-* 属性にも写す。
 * 変わったときだけ書く（null なら消す）。
 */
function marksOn(canvas: HTMLCanvasElement) {
  const last: Record<string, string | number | null> = {};
  return (key: string, value: string | number | null) => {
    if (value === last[key]) return;
    last[key] = value;
    if (value === null) delete canvas.dataset[key];
    else canvas.dataset[key] = String(value);
  };
}

export async function createScene(host: HTMLElement, game: GameLike, c: Content): Promise<MapView> {
  const app = await startApp(host);
  const canvas = app.canvas;
  const mark = marksOn(canvas);

  const tex = new SpriteTextures(c);
  const terrain = new Terrain(c, tex);
  const machines = new Machines(c, tex);
  const flow = new Flow(tex);
  const fever = new FeverSpotView(tex);
  const worms = new WormsView(tex);
  const cat = new CatView(tex);
  const houseHint = new HouseHintView(tex);
  const fx = new Fx();

  const world = new Container();
  world.addChild(
    terrain.back,
    terrain.dug,
    terrain.live,
    terrain.belts,
    // 最前線より下の暗がりは広間やベルトも覆う。機械とその品物はその上（買った機械は見える）
    terrain.dark,
    terrain.surface,
    machines.view,
    flow.items.view,
    // 最前線の部屋と掘削機は層のベルト・品物より手前（部屋が帰りのベルトの高さを通るとき、
    // ベルトや品物が掘削機に重ならないように）。縦穴を上がる品物は部屋の天井で終わる
    terrain.chamberView,
    machines.frontier,
    terrain.face,
    machines.labels,
    flow.marks.view,
    // 地上の作業員は地上の機械・品物・印より前（体が出荷の機械に隠れて足だけ前に出ないように）
    terrain.people,
    worms.view,
    fever.view,
    cat.sprite,
    houseHint.view,
    cat.hearts,
    fx.world,
  );
  const digHint = new DigHintView();
  app.stage.addChild(world, fx.screen, digHint.view);
  const coarse = media("(pointer: coarse)");
  const still = media("(prefers-reduced-motion: reduce)");

  const layout = new LiveLayout(game, c);
  const rates = new LiveRates(game, c);

  // ---- カメラ ----
  // 大きさは host の CSS px で持つ（renderer の screen は解像度で割った端数を含むことがある）
  const hostSize = () => ({
    w: host.clientWidth || app.screen.width,
    h: host.clientHeight || app.screen.height,
  });
  const camera = new CameraControl(
    hostSize(),
    () => ({ w: layout.current.width, h: layout.current.height }),
    layout.current.frontierY,
  );
  const onResize = () => camera.resize(hostSize());
  app.renderer.on("resize", onResize);

  // ---- 押せるものと入力 ----
  const targets = new MapTargets({
    game,
    content: c,
    canvas,
    camera,
    layout: () => layout.current,
    still,
    terrain,
    machines,
    fever,
    worms,
    cat,
    fx,
  });
  // いちばん先に登録する：HUD に知らせるより前に、絵のほうを動かしておく
  camera.onChange((cam, view) => {
    // マップが動いたら、出している説明は位置がずれるので消す
    targets.hideCard();
    // 画面に合わせた拡大率は小数になる。ドット絵は nearest のまま描く（小数倍のぼかしより、ときどき
    // 1px 太い列が出るほうが目立たない：Ruling AD の記録を参照）。世界の原点は機器の整数 px に置き、
    // ドットの並びがパンで揺れないようにする
    const r = app.renderer.resolution;
    world.scale.set(cam.zoom);
    world.position.set(
      Math.round((view.w / 2 - cam.x * cam.zoom) * r) / r,
      Math.round((view.h / 2 - cam.y * cam.zoom) * r) / r,
    );
  });
  const unbindInput = bindMapInput(canvas, camera, targets);
  canvas.style.cursor = "grab";

  // ---- 毎フレーム ----
  let time = 0;
  const frame = (ticker: Ticker) => {
    const dt = Math.min(0.1, ticker.deltaMS / 1000);
    time += dt;
    const s = game.state;
    const lay = layout.refresh();
    camera.settle(); // 世界の高さは深さとともに変わる
    rates.update(dt);
    const { belts, lines, live } = rates;

    const vr = camera.visible(32);
    const reduced = still();
    terrain.still = reduced;
    cat.still = reduced;
    terrain.setWorkshop(s.craft.level, s.craft.make.length > 0);
    mark("cityBuildings", terrain.setCity(s.city.built));
    // 地上の昼夜（24 分で一日）。空の濃さと太陽・月の位置だけを変える
    const clock = clockOf(s);
    terrain.setDaytime(clock.hours);
    mark("daytime", clock.period);
    terrain.update(lay, time, belts, camera.uncovered(labelCover(camera.insetRight)));
    // 同じ live なら何もしない（層を作り直した直後だけ、新しい文字に書き直す）
    if (live) {
      machines.setLive(live);
      terrain.setLive(live);
    }
    machines.update(s, lay, vr, dt);
    flow.update(lay, lines, vr, time, belts);
    mark("liveMine", terrain.firstMineText());
    worms.update(s, lay, time);
    fever.update(s, lay, time, activeSeason(s, c)?.color);
    cat.update(s, time, dt);
    houseHint.update(s, time, reduced);
    fx.update(dt, camera.toScreen);
    const f = lay.digFace;
    const faceTop = camera.toScreen({ x: f.x + f.w / 2, y: f.y });
    digHint.update(s.stats.clicks, coarse(), faceTop, camera.view.w, time);
    mark("hint", digHint.text);
  };
  app.ticker.add(frame);

  let destroyed = false;
  return {
    render(now) {
      if (!destroyed) app.ticker.update(now);
    },
    camera: () => camera.snapshot(),
    jumpToDepth(depth) {
      camera.lookAt(depthToY(depth, c));
    },
    jumpToFrontier() {
      const f = layout.refresh().digFace;
      camera.lookAt(f.y + f.h / 2, SHAFT_X);
    },
    /** 段を 1 つ動かす（f > 1 で拡大、f < 1 で縮小）。 */
    zoomBy(f) {
      if (f !== 1) camera.step(f > 1 ? 1 : -1);
    },
    viewHint(cover) {
      const visible = cover ? camera.uncovered(cover) : camera.visible();
      return feverViewHint(layout.refresh(), visible);
    },
    onCameraChange: (cb) => camera.onChange(cb),
    setInsetRight: (px) => camera.setInsetRight(px),
    setInsetTop: (px) => camera.setInsetTop(px),
    setNumbers(show) {
      terrain.setNumbers(show);
      mark("numbers", show ? "on" : "off");
    },
    onMachineHover: (cb) => targets.onMachineHover(cb),
    onOpenHouse: (cb) => targets.onOpenHouse(cb),
    destroy() {
      if (destroyed) return;
      destroyed = true;
      targets.destroy();
      camera.clearListeners();
      app.ticker.remove(frame);
      app.renderer.off("resize", onResize);
      unbindInput();
      app.destroy({ removeView: true }, { children: true });
      tex.destroy();
    },
  };
}
