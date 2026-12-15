// 起動：セーブを読み、ゲーム・マップ・HUD・自動セーブをつなぎ、毎フレーム進める。
import { mount } from "svelte";
import { CONTENT, t } from "./content";
import { Game } from "./core/game";
import { newGame } from "./core/state";
import type { MapView, ScreenCover } from "./render/map-view";
import { createScene } from "./render/scene";
import { logFirstErrorPerStage, startLoop } from "./loop";
import { layoutWorld, type WorldLayout } from "./render/world";
import { createAutosaver, type SaveStatus } from "./save/autosave";
import { takeHandoff } from "./save/handoff";
import {
  createIndexedDbSnapshots,
  loadBest,
  LocalSaveStore,
  MAIN_SAVE_KEY,
  newerSaveExists,
  type KeyValue,
} from "./save/storage";
import Hud from "./ui/Hud.svelte";
import NewerSave from "./ui/NewerSave.svelte";
import { saveBuyAmount } from "./ui/buy-amount";
import { createHud } from "./ui/hud.svelte";

type Pt = { x: number; y: number };
type AutosaveChannel = NonNullable<Parameters<typeof createAutosaver>[0]["channel"]>;

declare global {
  interface Window {
    /** 通しテストと不具合調査のための小さな窓口。 */
    __ugf?: {
      game: Game;
      map: MapView;
      layout(): WorldLayout;
      toScreen(p: Pt): Pt;
    };
  }
}

/** 読めなかったセーブの退避先（自動セーブで上書きして消さないため）。 */
const BROKEN_KEY = "ugf.save.broken";
/** これより前に保存したばかりなら、ページを離れるときの保存は省く（一つ前の版を本当に古いものとして残す）。 */
const PAGEHIDE_SKIP_MS = 1_000;

const storage: KeyValue = {
  get: (k) => localStorage.getItem(k),
  set: (k, v) => localStorage.setItem(k, v),
};
/** 時計は Date.now（端末の時計を合わせ直したら、それに従う）。 */
const realNow = () => Date.now();

async function start(): Promise<void> {
  // 前の住所から #ugf-import= でセーブが届いていれば、取り出してすぐ URL から消す（読み込むのは HUD ができてから）
  const handoff = takeHandoff(window);
  // 消されにくい保存領域を頼む（断られても続ける）
  void navigator.storage?.persist?.().catch(() => false);

  const local = new LocalSaveStore(storage);
  const snaps = createIndexedDbSnapshots();
  // 読み込む本体を覚えておく（loadBest は最初の await より前に localStorage を読むので、同じもの）。
  // これより後に別のタブが本体を書いたら、こちらは書かずに譲る
  const knownMain = local.peekMain();
  const loaded = await loadBest(local, snaps, realNow());
  // 新しい版のページが書いたセーブ（この版では読めない）があれば、新しいゲームを始めず、何も書かない
  // （本体・一つ前・スナップショット・「はじめから」の前のどれにも）。再読み込みをお願いする
  if (await newerSaveExists(local, snaps)) {
    mount(NewerSave, {
      target: document.getElementById("hud")!,
      props: { exportable: loaded?.state ?? null },
    });
    return;
  }
  let state = loaded?.state ?? null;
  let keptBroken = false;
  if (!state) {
    keptBroken = keepBrokenSave();
    state = newGame(Date.now());
    // 新しいゲームでは 1 台ずつの値段から（前の工場で選んだまとめ買いの数は持ち越さない）
    saveBuyAmount(1);
  }

  const game = new Game({ content: CONTENT, state });

  let saveStatus: SaveStatus | null = null;
  let lastSavedAt = -Infinity;
  // 別のタブが保存したら知らせてもらう（MessageEvent は data を持つので、そのまま渡せる）。
  // 画面の準備（await）より前につなぐ：そのあいだの書き込みにも気づけるように
  const channel =
    typeof BroadcastChannel === "function"
      ? (new BroadcastChannel("ugf") as AutosaveChannel)
      : undefined;
  const saver = createAutosaver({
    getState: () => game.state,
    local,
    snaps,
    now: Date.now,
    onStatus: (st) => {
      saveStatus = st;
      if (st.kind === "ok") lastSavedAt = st.at;
    },
    tabId: newTabId(),
    knownMain,
    channel,
  });
  // 別のタブが localStorage に書いたら、こちらは書くのをやめる
  addEventListener("storage", (e) => {
    if (e.key === MAIN_SAVE_KEY) saver.checkExternalWrite();
  });
  // 読み込めた状態をすぐスナップショットにも残す（このあと壊れても戻せるように）
  if (loaded) saver.snapshotNow();

  const mapHost = document.getElementById("map")!;
  const map = await createScene(mapHost, game, CONTENT);
  // 画面の準備のあいだに別のタブが書いていないか（storage イベントの取りこぼしにも備える）
  saver.checkExternalWrite();

  // 鉱脈は、いま見えている掘った範囲（HUD に隠れていないところ）に出す
  game.setViewHint(() => map.viewHint(hudCover(mapHost)));

  const hud = createHud(game, map, saver, () => saveStatus);
  mount(Hud, { target: document.getElementById("hud")!, props: { hud } });
  // 地図のいちばん上（地上）は、お金の帯と効果チップの下まで下ろせるようにする（帯が2段になっても）
  const topLeft = document.querySelector<HTMLElement>("#hud .hud-topleft");
  const syncInsetTop = () => map.setInsetTop(hudTopCover(mapHost));
  syncInsetTop();
  if (topLeft && typeof ResizeObserver === "function") {
    new ResizeObserver(syncInsetTop).observe(topLeft);
  }
  addEventListener("resize", syncInsetTop);
  if (keptBroken) hud.toast(t("ui.brokenSaveKept"));
  if (loaded && loaded.source !== "main") hud.toast(t("ui.loadedFromBackup"));
  // 届いたセーブ：ふだんの読み込みと同じ検証を通す。このブラウザにセーブがあれば、どちらで遊ぶかを聞く
  if (handoff.kind === "broken") hud.toast(t("ui.handoff.broken"));
  else if (handoff.kind === "text") hud.offerHandoff(handoff.text, loaded?.savedAt ?? null);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saver.saveNow();
  });
  addEventListener("pagehide", () => {
    if (Date.now() - lastSavedAt >= PAGEHIDE_SKIP_MS) saver.saveNow();
  });

  // ループは1本：ゲームを進め、自動セーブを見て、マップを描く（Pixi の ticker は自分では回らない）。
  // 1つの段が例外を投げても、ほかの段と次のフレームは続ける（地図の不具合で自動セーブを止めない）。
  // タブが隠れているあいだは requestAnimationFrame が止まり、戻ると advance が留守の分をまとめて進める
  startLoop(
    [
      ["advance", () => game.advance(realNow())],
      ["autosave", () => saver.tick()],
      ["render", (now) => map.render(now)],
    ],
    {
      raf: (cb) => requestAnimationFrame(cb),
      onError: logFirstErrorPerStage(),
      now: () => performance.now(),
    },
  );

  window.__ugf = {
    game,
    map,
    layout: () => layoutWorld(game.state, CONTENT),
    toScreen(p) {
      const cam = map.camera();
      return {
        x: (p.x - cam.x) * cam.zoom + mapHost.clientWidth / 2,
        y: (p.y - cam.y) * cam.zoom + mapHost.clientHeight / 2,
      };
    },
  };
}

/** HUD のうち、地図の端を隠しているもの。 */
const HUD_COVER_SELECTOR = "#hud .hud-resources, #hud .hud-mapctl, #hud .hud-shop, #hud .hud-cat";

/**
 * HUD に隠れている地図の端の幅（画面の px）。縦長のもの（PC の店・地図の操作）は近いほうの左右から、
 * 横長のもの（お金の帯・猫・スマホのシート）は近いほうの上下から隠すものとして数える。
 */
function hudCover(host: HTMLElement): ScreenCover {
  const box = host.getBoundingClientRect();
  const cover: ScreenCover = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const el of document.querySelectorAll<HTMLElement>(HUD_COVER_SELECTOR)) {
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) continue;
    if (b.height > b.width) {
      if (b.left + b.width / 2 > box.left + box.width / 2) {
        cover.right = Math.max(cover.right, box.right - b.left);
      } else cover.left = Math.max(cover.left, b.right - box.left);
    } else if (b.top + b.height / 2 < box.top + box.height / 2) {
      cover.top = Math.max(cover.top, b.bottom - box.top);
    } else cover.bottom = Math.max(cover.bottom, box.bottom - b.top);
  }
  return cover;
}

/** 上に浮かぶ HUD（お金の帯と効果チップ）。案内やおかえりは一時的なので数えない。 */
const HUD_TOP_SELECTOR = "#hud .hud-resources, #hud .hud-chips";
/** 上の HUD と地上のあいだにあける隙間（画面 px）。 */
const HUD_TOP_GAP = 6;

/** 地図の上で、お金の帯と効果チップに隠れる高さ（画面 px。無ければ 0）。 */
function hudTopCover(host: HTMLElement): number {
  const top = host.getBoundingClientRect().top;
  let bottom = 0;
  for (const el of document.querySelectorAll<HTMLElement>(HUD_TOP_SELECTOR)) {
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) continue;
    bottom = Math.max(bottom, b.bottom - top);
  }
  return bottom > 0 ? Math.ceil(bottom + HUD_TOP_GAP) : 0;
}

/** 本体のセーブが残っているのに読めなかったら、新しいゲームを始める前に別の場所へ写しておく。退避したら true。 */
function keepBrokenSave(): boolean {
  try {
    const text = storage.get(MAIN_SAVE_KEY);
    if (text === null) return false;
    storage.set(BROKEN_KEY, text);
    return true;
  } catch {
    // 退避できなくてもゲームは始める
    return false;
  }
}

/** タブの識別子。crypto.randomUUID は安全な接続（https・localhost）でしか使えない。 */
function newTabId(): string {
  const c: Partial<Crypto> | undefined = globalThis.crypto;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** 起動に失敗したら、黒い画面のままにせず理由を出す。 */
function showBootError(err: unknown): void {
  console.error(err);
  const box = document.createElement("div");
  box.setAttribute("role", "alert");
  box.style.cssText =
    "position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;background:#17140f;color:#efe6d8;font:16px 'Zen Kaku Gothic New',system-ui,sans-serif;text-align:center;z-index:100";
  const msg = document.createElement("p");
  msg.style.margin = "0";
  msg.textContent = t("app.bootFailed");
  const detail = document.createElement("p");
  detail.style.cssText =
    "margin:0;font-size:12px;color:#b4a792;max-width:40em;word-break:break-all";
  detail.textContent = err instanceof Error ? err.message : String(err);
  box.append(msg, detail);
  document.body.append(box);
}

start().catch(showBootError);
