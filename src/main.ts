// 起動：セーブを読み、ゲーム・マップ・HUD・自動セーブをつなぎ、毎フレーム進める。
import { mount } from "svelte";
import { CONTENT } from "./content";
import { Game } from "./core/game";
import { newGame } from "./core/state";
import type { MapView } from "./render/map-view";
import { createScene } from "./render/scene";
import { layoutWorld, type WorldLayout } from "./render/world";
import { createAutosaver, type SaveStatus } from "./save/autosave";
import { createIndexedDbSnapshots, loadBest, LocalSaveStore, type KeyValue } from "./save/storage";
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

const MAIN_KEY = "ugf.save.main";
/** 読めなかったセーブの退避先（自動セーブで上書きして消さないため）。 */
const BROKEN_KEY = "ugf.save.broken";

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
  if (!state) {
    keepBrokenSave();
    state = newGame(Date.now());
  }

  const game = new Game({ content: CONTENT, state });
  const mapHost = document.getElementById("map")!;
  const map = await createScene(mapHost, game, CONTENT);

  let saveStatus: SaveStatus | null = null;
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
    },
    tabId: crypto.randomUUID(),
    channel,
  });

  const hud = createHud(game, map, saver, () => saveStatus);
  mount(Hud, { target: document.getElementById("hud")!, props: { hud } });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saver.saveNow();
  });
  addEventListener("pagehide", () => saver.saveNow());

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

/** 本体のセーブが残っているのに読めなかったら、新しいゲームを始める前に別の場所へ写しておく。 */
function keepBrokenSave(): void {
  try {
    const text = storage.get(MAIN_KEY);
    if (text !== null) storage.set(BROKEN_KEY, text);
  } catch {
    // 退避できなくてもゲームは始める
  }
}

void start();
