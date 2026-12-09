// 起動：セーブを読み、ゲーム・マップ・HUD・自動セーブをつなぎ、毎フレーム進める。
import { mount } from "svelte";
import { CONTENT, t } from "./content";
import { Game } from "./core/game";
import { newGame } from "./core/state";
import type { MapView } from "./render/map-view";
import { createScene } from "./render/scene";
import { layoutWorld, type WorldLayout } from "./render/world";
import { createAutosaver, type SaveStatus } from "./save/autosave";
import {
  createIndexedDbSnapshots,
  loadBest,
  LocalSaveStore,
  MAIN_SAVE_KEY,
  type KeyValue,
} from "./save/storage";
import Hud from "./ui/Hud.svelte";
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
const realNow = () => performance.timeOrigin + performance.now();

async function start(): Promise<void> {
  // 消されにくい保存領域を頼む（断られても続ける）
  void navigator.storage?.persist?.().catch(() => false);

  const local = new LocalSaveStore(storage);
  const snaps = createIndexedDbSnapshots();
  let state = await loadBest(local, snaps);
  let keptBroken = false;
  if (!state) {
    keptBroken = keepBrokenSave();
    state = newGame(Date.now());
  }

  const game = new Game({ content: CONTENT, state });
  const mapHost = document.getElementById("map")!;
  const map = await createScene(mapHost, game, CONTENT);

  let saveStatus: SaveStatus | null = null;
  let lastSavedAt = -Infinity;
  // 別のタブが保存したら知らせてもらう（MessageEvent は data を持つので、そのまま渡せる）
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
    channel,
  });

  const hud = createHud(game, map, saver, () => saveStatus);
  mount(Hud, { target: document.getElementById("hud")!, props: { hud } });
  if (keptBroken) hud.toast(t("ui.brokenSaveKept"));

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saver.saveNow();
  });
  addEventListener("pagehide", () => {
    if (Date.now() - lastSavedAt >= PAGEHIDE_SKIP_MS) saver.saveNow();
  });

  const loop = () => {
    game.advance(realNow());
    saver.tick();
    requestAnimationFrame(loop);
  };
  loop();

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
