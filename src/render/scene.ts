// 全画面の工場マップ（PixiJS）。描画の部品を組み立て、カメラと入力をつなぐ。
import { Application, Container, TextureSource, type Ticker } from "pixi.js";
import { t } from "../content/strings";
import type { Content } from "../content/types";
import { clockOf } from "../core/daytime";
import { liveFor, type LiveView } from "../core/live";
import type { LayerLine, Rates } from "../core/rates";
import { activeSeason } from "../core/season";
import type { GameState } from "../core/types";
import { CameraControl } from "./camera-control";
import { bindMapInput } from "./map-input";
import { MapTargets } from "./map-targets";
import { feverViewHint, type GameLike, type MapView } from "./map-view";
import { CatView, FeverSpotView } from "./scene-actors";
import { Flow } from "./scene-flow";
import { Fx } from "./scene-fx";
import { HouseHintView } from "./house-hint-view";
import { BeltClock, digHint, digHintAlpha } from "./scene-logic";
import { Machines } from "./scene-machines";
import { label, Terrain } from "./scene-terrain";
import { SpriteTextures } from "./textures";
import { depthToY, layoutWorld, SHAFT_X, type WorldLayout } from "./world";
import { WormsView } from "./worms-view";

export type { GameLike, MachineHover, MapView } from "./map-view";

/** 生産レートは毎フレームでなくてよい（重い計算を間引く）。 */
const RATES_EVERY_S = 0.25;
const BACKGROUND = 0x17140f;
/** 層のラベルを置かない画面の右端・下端の幅（画面 px。スマホの地図の操作の列と、閉じたシート）。 */
const LABEL_CLEAR = { right: 64, bottom: 96 };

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

export async function createScene(host: HTMLElement, game: GameLike, c: Content): Promise<MapView> {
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
  const canvas = app.canvas;
  canvas.style.display = "block";
  canvas.style.touchAction = "none";
  host.appendChild(canvas);

  const tex = new SpriteTextures(c);
  const terrain = new Terrain(c, tex);
  const machines = new Machines(c, tex);
  const flow = new Flow(tex);
  const belts = new BeltClock();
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
  // はじめての一掘りの案内（画面座標。掘削面の上に付いていく）
  const hint = label("", 18, 0xffd98a);
  hint.anchor.set(0.5, 1);
  hint.visible = false;
  app.stage.addChild(world, fx.screen, hint);
  const coarse = media("(pointer: coarse)");
  const still = media("(prefers-reduced-motion: reduce)");
  let hintKey: string | null = null;

  // ---- 配置 ----
  let layout: WorldLayout = layoutWorld(game.state, c);
  // 配置は深さか機械が変わったときだけ計算し直す
  let layoutOf: { s: GameState; key: string } = { s: game.state, key: "" };
  const refreshLayout = () => {
    const s = game.state;
    const key = `${s.depth}|${s.machines.length}|${s.nextMachineId}`;
    if (s === layoutOf.s && key === layoutOf.key) return;
    layoutOf = { s, key };
    layout = layoutWorld(s, c);
  };

  // ---- カメラ ----
  // 大きさは host の CSS px で持つ（renderer の screen は解像度で割った端数を含むことがある）
  const hostSize = () => ({
    w: host.clientWidth || app.screen.width,
    h: host.clientHeight || app.screen.height,
  });
  const camera = new CameraControl(
    hostSize(),
    () => ({ w: layout.width, h: layout.height }),
    layout.frontierY,
  );
  const onResize = () => camera.resize(hostSize());
  app.renderer.on("resize", onResize);

  // ---- 押せるものと入力 ----
  const targets = new MapTargets({
    game,
    content: c,
    canvas,
    camera,
    layout: () => layout,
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

  const HINT_MARGIN = 8;
  const updateHint = () => {
    const key = digHint(game.state.stats.clicks, coarse());
    if (key !== hintKey) {
      hintKey = key;
      // canvas の中身は DOM から見えないので、いまの案内を属性にも写す（通しテスト用）
      if (key) canvas.dataset.hint = hint.text = t(key);
      else delete canvas.dataset.hint;
    }
    const f = layout.digFace;
    const p = camera.toScreen({ x: f.x + f.w / 2, y: f.y });
    // 掘削面が画面の上へ外れたら出さない（下へ外れたときは案内も一緒に画面外）
    hint.visible = !!key && p.y - HINT_MARGIN >= hint.height;
    if (!hint.visible) return;
    const half = hint.width / 2 + HINT_MARGIN;
    hint.position.set(
      Math.round(Math.max(half, Math.min(camera.view.w - half, p.x))),
      Math.round(p.y - HINT_MARGIN),
    );
    hint.alpha = digHintAlpha(time);
  };

  /**
   * 「？？？ 50m」を置かない画面の端（画面 px）。右はショップと地図の操作（PC は insetRight）、スマホでも
   * 地図の操作の列（44px＋余白）は避ける。下は閉じたシートのタブと猫の顔。
   */
  const labelCover = () => ({
    top: 0,
    right: Math.max(camera.insetRight, LABEL_CLEAR.right),
    bottom: LABEL_CLEAR.bottom,
    left: 0,
  });

  // ---- 毎フレーム ----
  let time = 0;
  let ratesAge = Infinity;
  let lines: LayerLine[] = [];
  let rates: Rates | null = null;
  let ratesOf: GameState | null = null;
  let live: LiveView | null = null;
  // 通しテスト用：地図の数字を出しているか・いちばん上の層の採掘の行（canvas の中は DOM から見えない）
  let numbersAttr: string | null | undefined;
  let cityAttr = -1;
  let periodAttr = "";
  const updateNumbersAttr = () => {
    const text = terrain.firstMineText();
    if (text === numbersAttr) return;
    numbersAttr = text;
    if (text) canvas.dataset.liveMine = text;
    else delete canvas.dataset.liveMine;
  };
  const frame = (ticker: Ticker) => {
    const dt = Math.min(0.1, ticker.deltaMS / 1000);
    time += dt;
    const s = game.state;
    refreshLayout();
    camera.settle(); // 世界の高さは深さとともに変わる

    ratesAge += dt;
    if (ratesAge >= RATES_EVERY_S) {
      ratesAge = 0;
      const r: Rates = game.rates();
      if (r !== rates || s !== ratesOf) {
        // レートが変わったときだけ：いまの数字・機械の動く速さ・ベルトの速さ
        rates = r;
        ratesOf = s;
        lines = r.lines;
        live = liveFor(s, c, r);
        belts.setRates(lines, r.powerEfficiency);
      }
    }
    belts.advance(dt);

    const vr = camera.visible(32);
    const reduced = still();
    terrain.still = reduced;
    cat.still = reduced;
    terrain.setWorkshop(s.craft.level, s.craft.make.length > 0);
    const city = terrain.setCity(s.city.built);
    if (city !== cityAttr) {
      cityAttr = city;
      // 通しテスト用：地上に描いている工場都市の建物の数
      canvas.dataset.cityBuildings = String(city);
    }
    // 地上の昼夜（24 分で一日）。空の濃さと太陽・月の位置だけを変える
    const clock = clockOf(s);
    terrain.setDaytime(clock.hours);
    if (clock.period !== periodAttr) {
      periodAttr = clock.period;
      // 通しテスト用：地上の時間帯（morning / day / evening / night）
      canvas.dataset.daytime = clock.period;
    }
    terrain.update(layout, time, belts, camera.uncovered(labelCover()));
    // 同じ live なら何もしない（層を作り直した直後だけ、新しい文字に書き直す）
    if (live) {
      machines.setLive(live);
      terrain.setLive(live);
    }
    machines.update(s, layout, vr, dt);
    flow.update(layout, lines, vr, time, belts);
    updateNumbersAttr();
    worms.update(s, layout, time);
    fever.update(s, layout, time, activeSeason(s, c)?.color);
    cat.update(s, time, dt);
    houseHint.update(s, time, reduced);
    fx.update(dt, camera.toScreen);
    updateHint();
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
      refreshLayout();
      camera.lookAt(layout.digFace.y + layout.digFace.h / 2, SHAFT_X);
    },
    /** 段を 1 つ動かす（f > 1 で拡大、f < 1 で縮小）。 */
    zoomBy(f) {
      if (f !== 1) camera.step(f > 1 ? 1 : -1);
    },
    viewHint(cover) {
      refreshLayout();
      return feverViewHint(layout, cover ? camera.uncovered(cover) : camera.visible());
    },
    onCameraChange: (cb) => camera.onChange(cb),
    setInsetRight: (px) => camera.setInsetRight(px),
    setInsetTop: (px) => camera.setInsetTop(px),
    setNumbers(show) {
      terrain.setNumbers(show);
      canvas.dataset.numbers = show ? "on" : "off";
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
