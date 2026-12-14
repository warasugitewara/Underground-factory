// 全画面の工場マップ（PixiJS）。描画の部品を組み立て、カメラと入力をつなぐ。
import { tierOf } from "../core/tier";
import { Application, Container, TextureSource, type Ticker } from "pixi.js";
import { feverClaimText } from "../content/fever-text";
import { t } from "../content/strings";
import type { Content } from "../content/types";
import type { ClickResult } from "../core/actions";
import { clockOf } from "../core/daytime";
import { formatJa } from "../core/numbers";
import { liveFor, type LiveView } from "../core/live";
import type { LayerLine, Rates } from "../core/rates";
import { activeSeason } from "../core/season";
import type { GameState } from "../core/types";
import {
  centerOn,
  clampCamera,
  followTopStop,
  fitZoom,
  panBy,
  screenToWorld,
  snapZoom,
  stepZoom,
  wheelZoomStep,
  zoomAt,
  zoomStops,
  type Camera,
} from "./camera";
import { interpretWheel, PointerTracker, type Gesture } from "./input";
import {
  feverViewHint,
  uncovered,
  type GameLike,
  type MachineHover,
  type MapView,
} from "./map-view";
import { CatView, FeverSpotView } from "./scene-actors";
import { Flow } from "./scene-flow";
import { Fx } from "./scene-fx";
import { isHouseDoor } from "./house-door";
import { HouseHintView } from "./house-hint-view";
import { BeltClock, contains, digHint, digHintAlpha, viewRect } from "./scene-logic";
import { Machines } from "./scene-machines";
import { label, Terrain } from "./scene-terrain";
import { SpriteTextures } from "./textures";
import { depthToY, layoutWorld, machineAt, SHAFT_X, WORLD_W, type WorldLayout } from "./world";
import { WormsView } from "./worms-view";

export type { GameLike, MachineHover, MapView } from "./map-view";

type Pt = { x: number; y: number };
type View = { w: number; h: number };

/** 生産レートは毎フレームでなくてよい（重い計算を間引く）。 */
const RATES_EVERY_S = 0.25;
const BACKGROUND = 0x17140f;
/** 層のラベルを置かない画面の右端・下端の幅（画面 px。スマホの地図の操作の列と、閉じたシート）。 */
const LABEL_CLEAR = { right: 64, bottom: 96 };

/** 画面の密度（2 より上は 2 として描く：重くなりすぎないように）。 */
const deviceRatio = () => Math.min(2, window.devicePixelRatio || 1);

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
  const coarse = window.matchMedia?.("(pointer: coarse)");
  const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let hintKey: string | null = null;

  // ---- カメラ ----
  let view: View = {
    w: host.clientWidth || app.screen.width,
    h: host.clientHeight || app.screen.height,
  };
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
  const worldSize = () => ({ w: layout.width, h: layout.height });
  // 右に浮かぶショップなどに隠れる幅（HUD が setInsetRight で知らせる）
  let insetRight = 0;
  // 上に浮かぶお金の帯と効果チップに隠れる高さ（HUD の大きさから main.ts が setInsetTop で知らせる）
  let insetTop = 0;
  // 既定の拡大率は「画面に合わせる」（Ruling AD）：世界の幅が、ショップの左の見えている幅にちょうど収まる。
  // 手で拡大縮小するまでは、画面の大きさが変わるたびに合わせ直す
  let fit = fitZoom(view.w, insetRight, WORLD_W);
  let stops = zoomStops(fit);
  let autoFit = true;
  let cam: Camera = clampCamera({ x: 0, y: layout.frontierY, zoom: fit }, view, worldSize());
  const camListeners = new Set<(cam: Camera, view: View) => void>();

  // ---- 機械の説明（ホバー・タップ） ----
  const defs = new Map(c.machines.map((m) => [m.id, m]));
  const hoverListeners = new Set<(h: MachineHover | null) => void>();
  const houseListeners = new Set<() => void>();
  let hoverId: number | null = null;
  const emitHover = (h: MachineHover | null) => {
    if (!h && hoverId === null) return;
    hoverId = h?.id ?? null;
    machines.setFocus(hoverId);
    for (const cb of hoverListeners) cb(h);
  };

  // 画面に合わせた拡大率は小数になる。ドット絵は nearest のまま描く（小数倍のぼかしより、ときどき
  // 1px 太い列が出るほうが目立たない：Ruling AD の記録を参照）。世界の原点は機器の整数 px に置き、
  // ドットの並びがパンで揺れないようにする
  const applyCamera = () => {
    const r = app.renderer.resolution;
    world.scale.set(cam.zoom);
    world.position.set(
      Math.round((view.w / 2 - cam.x * cam.zoom) * r) / r,
      Math.round((view.h / 2 - cam.y * cam.zoom) * r) / r,
    );
  };
  const setCamera = (next: Camera, force = false) => {
    const clamped = clampCamera(next, view, worldSize(), insetRight, insetTop);
    const changed =
      clamped.x !== cam.x || clamped.y !== cam.y || clamped.zoom !== cam.zoom || force;
    cam = clamped;
    if (!changed) return;
    // マップが動いたら、出している説明は位置がずれるので消す
    emitHover(null);
    applyCamera();
    for (const cb of camListeners) cb({ ...cam }, { ...view });
  };
  applyCamera();

  /** 画面の大きさ・右の HUD の幅が変わったとき：合わせた拡大率を測り直し、手で変えていなければ合わせる。 */
  const refit = () => {
    fit = fitZoom(view.w, insetRight, WORLD_W);
    stops = zoomStops(fit);
    setCamera(autoFit ? { ...cam, zoom: fit } : cam, true);
  };
  // 大きさは host の CSS px で持つ（renderer の screen は解像度で割った端数を含むことがある）
  const hostSize = (): View => ({
    w: host.clientWidth || app.screen.width,
    h: host.clientHeight || app.screen.height,
  });
  const onResize = () => {
    view = hostSize();
    refit();
  };
  app.renderer.on("resize", onResize);

  /**
   * 拡大率は段（zoomStops：ZOOM_STEPS と画面に合わせた倍率）の値ちょうどにする。at（画面座標）の下の点は
   * 動かさない。合わせた倍率に戻ったら、また画面の大きさに合わせて付いていく。縮小・拡大とも端の段で止まる。
   */
  const zoomTo = (z: number, at: Pt) => {
    autoFit = Math.abs(z - fit) < 1e-9;
    const next = zoomAt(cam, z / cam.zoom, at, view);
    setCamera({ ...next, zoom: z });
  };

  const toScreen = (p: Pt): Pt => ({
    x: (p.x - cam.x) * cam.zoom + view.w / 2,
    y: (p.y - cam.y) * cam.zoom + view.h / 2,
  });
  const faceCenter = (): Pt => ({
    x: layout.digFace.x + layout.digFace.w / 2,
    y: layout.digFace.y + layout.digFace.h / 3,
  });

  // ---- クリック（掘る）とフィーバー ----
  const shownClicks = new WeakSet<object>();
  let tapAt: Pt | null = null;
  const showClick = (r: ClickResult, at: Pt) => {
    if (shownClicks.has(r)) return;
    shownClicks.add(r);
    fx.float(t("map.gain", { money: formatJa(r.money) }), at);
  };
  // HUD など別の場所からのクリックも、最前線から数字を出す（自分のタップは二重にしない）
  const offClick = game.on("click", (r) => {
    terrain.strike(); // つるはしを岩に当てる
    showClick(r, tapAt ?? faceCenter());
  });

  /** 画面の点の下の機械（「×N」にまとめた分は無し）。 */
  const machineHit = (screen: Pt): MachineHover | null => {
    const m = machineAt(layout, game.state, screenToWorld(cam, screen, view));
    const def = m && defs.get(m.type);
    if (!m || !def) return null;
    return { id: m.id, type: m.type, layer: m.layer, tier: tierOf(m), stage: def.stage, screen };
  };

  // 通しテスト用：猫をなでた回数（canvas の中は DOM から見えない）
  let catPets = 0;
  let catHisses = 0;
  let catFevers = 0;
  const tap = (screen: Pt) => {
    const w = screenToWorld(cam, screen, view);
    const spot = fever.hit(w);
    // 地底のワーム（C6）：押したら倒して、返ったお金を出す（鉱脈が重なっていれば鉱脈が先）
    const worm = !spot && game.popWorm ? worms.hit(w) : null;
    if (worm) {
      emitHover(null);
      const r = game.popWorm!(worm.id);
      if (r) {
        const color = r.golden ? 0xffe27a : 0xe89a9a;
        fx.float(t("map.gain", { money: formatJa(r.money) }), worm, color, r.golden ? 26 : 20);
        if (!reducedMotion?.matches) fx.chipsAt(worm, color);
      }
      return;
    }
    // 猫を押したら、なでる（飾りの反応だけ。猫は機械より前に描くので、重なる機械より先）
    if (!spot && cat.hit(w)) {
      emitHover(null);
      const r = cat.pet();
      canvas.dataset.catPets = String(++catPets);
      if (r === "hiss") {
        // しつこくなですぎた：威嚇（飾りだけ）
        canvas.dataset.catHisses = String(++catHisses);
        fx.float(t("map.cat.hiss"), cat.head(), 0xe8836a, 18);
      } else if (r === "pet" && game.petCat?.()) {
        // ごく低い確率で、猫がごきげんになって短い鉱脈フィーバー
        canvas.dataset.catFevers = String(++catFevers);
        const at = cat.head();
        fx.float(t("fever.cat"), at, 0xffd98a, 20);
        if (!reducedMotion?.matches) {
          fx.ring(at, 0xffd98a);
          fx.chipsAt(at, 0xffd98a);
        }
      }
      return;
    }
    // 地上の猫小屋（家）を押したら家の中へ（鉱脈・ワームが重なっていればそちらが先）
    if (!spot && isHouseDoor(w)) {
      emitHover(null);
      for (const cb of houseListeners) cb();
      return;
    }
    // 機械をタップしたら説明を出す。ほかの場所なら消して、いつもどおり（掘る・フィーバー）
    emitHover(spot || contains(layout.digFace, w) ? null : machineHit(screen));
    if (spot) {
      const claim = game.claimFever();
      if (claim) {
        fx.float(feverClaimText(claim), spot, 0xffd98a, 20);
        if (claim.comboUp) {
          // コンボ：大きな「コンボ！×n」と、光の輪とかけら（動きを減らす設定では文字だけ）
          fx.float(t("fx.combo", { n: claim.combo }), { x: spot.x, y: spot.y - 28 }, 0xffe27a, 34);
          if (!reducedMotion?.matches) {
            fx.ring(spot, 0xffd98a);
            fx.chipsAt(spot, 0xffd98a);
          }
        }
      }
      return;
    }
    if (contains(layout.digFace, w)) {
      tapAt = w;
      try {
        showClick(game.click(), w);
      } finally {
        tapAt = null;
      }
      fx.chipsAt(w, 0xa39c8c);
    }
  };

  // ---- 入力 ----
  const tracker = new PointerTracker();
  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const apply = (g: Gesture | null) => {
    if (!g) return;
    if (g.kind === "pan") setCamera(panBy(cam, g.dx, g.dy));
    else if (g.kind === "zoom") setCamera(zoomAt(cam, g.factor, g.at, view));
    else tap(g.at);
  };
  // ピンチ中は連続で拡大縮小し、指を離したらいちばん近い段にそろえる
  let pinchAt: Pt | null = null;
  const applyPointer = (g: Gesture | null) => {
    if (g?.kind === "zoom") {
      pinchAt = g.at;
      autoFit = false;
    }
    apply(g);
    if (pinchAt && tracker.active < 2) {
      zoomTo(snapZoom(cam.zoom, stops), pinchAt);
      pinchAt = null;
    }
  };
  const updateHover = (p: Pt | null) => {
    const w = p && screenToWorld(cam, p, view);
    const overFace = !!w && contains(layout.digFace, w);
    const over =
      overFace || (!!w && (!!fever.hit(w) || !!worms.hit(w) || cat.hit(w) || isHouseDoor(w)));
    terrain.setHover(overFace);
    // ドラッグ中は説明を出さない
    const machine = p && !over && tracker.active === 0 ? machineHit(p) : null;
    emitHover(machine);
    canvas.style.cursor = over
      ? "pointer"
      : machine
        ? "help"
        : tracker.active > 0
          ? "grabbing"
          : "grab";
  };

  const onDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    canvas.setPointerCapture?.(e.pointerId);
    const p = local(e);
    applyPointer(tracker.down(e.pointerId, p.x, p.y));
  };
  const onMove = (e: PointerEvent) => {
    const p = local(e);
    applyPointer(tracker.move(e.pointerId, p.x, p.y));
    if (e.pointerType === "mouse") updateHover(p);
  };
  const onUp = (e: PointerEvent) => {
    const p = local(e);
    applyPointer(tracker.move(e.pointerId, p.x, p.y));
    applyPointer(tracker.up(e.pointerId));
    if (e.pointerType === "mouse") updateHover(p);
  };
  const onCancel = (e: PointerEvent) => {
    applyPointer(tracker.cancel(e.pointerId));
  };
  // タッチでは指を離すと pointerleave が来るので、タップで出した説明を消さないようにマウスだけ
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType === "mouse") updateHover(null);
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? view.h : 1;
    const p = local(e);
    const deltaY = e.deltaY * unit;
    const g = interpretWheel({ deltaY, ctrlKey: e.ctrlKey, x: p.x, y: p.y });
    if (g.kind !== "zoom") return apply(g);
    // Ctrl＋ホイールは 1 ノッチで 1 段
    const r = wheelZoomStep(wheelAcc, deltaY);
    wheelAcc = r.acc;
    if (r.step !== 0) zoomTo(stepZoom(cam.zoom, r.step, stops), g.at);
  };
  let wheelAcc = 0;
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onCancel);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.style.cursor = "grab";

  const HINT_MARGIN = 8;
  const updateHint = () => {
    const key = digHint(game.state.stats.clicks, !!coarse?.matches);
    if (key !== hintKey) {
      hintKey = key;
      // canvas の中身は DOM から見えないので、いまの案内を属性にも写す（通しテスト用）
      if (key) canvas.dataset.hint = hint.text = t(key);
      else delete canvas.dataset.hint;
    }
    const f = layout.digFace;
    const p = toScreen({ x: f.x + f.w / 2, y: f.y });
    // 掘削面が画面の上へ外れたら出さない（下へ外れたときは案内も一緒に画面外）
    hint.visible = !!key && p.y - HINT_MARGIN >= hint.height;
    if (!hint.visible) return;
    const half = hint.width / 2 + HINT_MARGIN;
    hint.position.set(
      Math.round(Math.max(half, Math.min(view.w - half, p.x))),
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
    right: Math.max(insetRight, LABEL_CLEAR.right),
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
    setCamera(cam); // 世界の高さは深さとともに変わる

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

    const vr = viewRect(cam, view, 32);
    terrain.still = reducedMotion?.matches ?? false;
    cat.still = terrain.still;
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
    terrain.update(layout, time, belts, uncovered(viewRect(cam, view), labelCover(), cam.zoom));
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
    houseHint.update(s, time, !!reducedMotion?.matches);
    fx.update(dt, toScreen);
    updateHint();
  };
  app.ticker.add(frame);

  let destroyed = false;
  return {
    render(now) {
      if (!destroyed) app.ticker.update(now);
    },
    camera: () => ({ ...cam }),
    jumpToDepth(depth) {
      setCamera(centerOn(cam, depthToY(depth, c)));
    },
    jumpToFrontier() {
      refreshLayout();
      setCamera({ ...cam, x: SHAFT_X, y: layout.digFace.y + layout.digFace.h / 2 });
    },
    /** 段を 1 つ動かす（f > 1 で拡大、f < 1 で縮小）。 */
    zoomBy(f) {
      if (f === 1) return;
      zoomTo(stepZoom(cam.zoom, f > 1 ? 1 : -1, stops), { x: view.w / 2, y: view.h / 2 });
    },
    viewHint(cover) {
      refreshLayout();
      const vr = viewRect(cam, view);
      return feverViewHint(layout, cover ? uncovered(vr, cover, cam.zoom) : vr);
    },
    /** 登録した時点の状態でも 1 回呼ぶ（ミニマップの初期表示のため）。 */
    onCameraChange(cb) {
      camListeners.add(cb);
      cb({ ...cam }, { ...view });
      return () => camListeners.delete(cb);
    },
    setInsetRight(px) {
      if (px === insetRight) return;
      insetRight = px;
      refit();
    },
    setInsetTop(px) {
      if (px === insetTop) return;
      // いちばん上にいたら、新しい高さでもいちばん上に（伸びた HUD の下に地上を出す）
      const next = followTopStop(cam, view, worldSize(), insetRight, insetTop, px);
      insetTop = px;
      setCamera(next, true);
    },
    setNumbers(show) {
      terrain.setNumbers(show);
      canvas.dataset.numbers = show ? "on" : "off";
    },
    onMachineHover(cb) {
      hoverListeners.add(cb);
      return () => hoverListeners.delete(cb);
    },
    onOpenHouse(cb) {
      houseListeners.add(cb);
      return () => houseListeners.delete(cb);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      offClick();
      camListeners.clear();
      hoverListeners.clear();
      houseListeners.clear();
      app.ticker.remove(frame);
      app.renderer.off("resize", onResize);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onCancel);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("wheel", onWheel);
      app.destroy({ removeView: true }, { children: true });
      tex.destroy();
    },
  };
}
