// 開発用プレビュー（hud-preview.html から読み込む）。本番ビルドには含まれない。
import { mount } from "svelte";
import { CONTENT } from "../content";
import { Game } from "../core/game";
import { newGame } from "../core/state";
import { tierOf } from "../core/tier";
import type { Camera } from "../render/camera";
import type { MapView } from "../render/map-view";
import type { SaveStatus } from "../save/autosave";
import Hud from "./Hud.svelte";
import { createHud } from "./hud.svelte";

const now = Date.now();
const s = newGame(now - 3 * 3_600_000);
s.depth = 186;
s.money = 1e6;
s.cat.points = 7;
s.blueprints.total = 3;
s.blueprints.unspent = 1;
s.earnedAllTime = 1e11;
s.achievements = ["earn-1k", "clicks-1"];

const game = new Game({ content: CONTENT, state: s });
for (let i = 0; i < 12; i++) game.buyMachine("drill", "iron");
for (let i = 0; i < 8; i++) game.buyMachine("belt", "iron");
for (let i = 0; i < 5; i++) game.buyMachine("smelter", "bedrock");
for (let i = 0; i < 3; i++) game.buyMachine("gen-coal", "bedrock");
for (let i = 0; i < 4; i++) game.buyMachine("ship-depot", "surface");
for (let i = 0; i < 3; i++) game.buyMachine("digger", "frontier");
for (const id of ["drill-1", "belt-1", "power-1", "global-1", "click-1"]) game.buyUpgrade(id);
s.machineLevels.drill = 5;
s.money = 8920;
s.cat.mood = 82;

let cam: Camera = { x: 960, y: 600, zoom: 1 };
const listeners = new Set<(c: Camera, v: { w: number; h: number }) => void>();
const notify = () => {
  for (const l of listeners) l(cam, { w: innerWidth, h: innerHeight });
};
const map: MapView = {
  render: () => {},
  camera: () => cam,
  jumpToDepth: (d) => {
    console.log("jumpToDepth", d);
  },
  jumpToFrontier: () => {
    console.log("jumpToFrontier");
  },
  zoomBy: (f) => {
    cam = { ...cam, zoom: Math.min(4, Math.max(0.5, cam.zoom * f)) };
    notify();
  },
  onCameraChange: (cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  viewHint: () => null,
  setInsetRight: () => {},
  setInsetTop: () => {},
  setNumbers: () => {},
  onOpenHouse: () => () => {},
  // プレビューでは ?info を付けると、採掘ドリルの説明を出しておく
  onMachineHover: (cb) => {
    const m = s.machines.find((x) => x.type === "drill");
    if (params.has("info") && m) {
      cb({
        id: m.id,
        type: m.type,
        layer: m.layer,
        tier: tierOf(m),
        stage: "mine",
        screen: { x: 420, y: 360 },
      });
    }
    return () => {};
  },
  destroy: () => {},
};

const status: SaveStatus = { kind: "ok", at: now - 12_000 };
const params = new URLSearchParams(location.search);
const saver = {
  saveNow: () => {},
  snapshotNow: () => true,
  keepBeforeReset: () => "ok" as const,
  beforeReset: () => null,
};
const hud = createHud(game, map, saver, () =>
  params.has("otherTab") ? { kind: "otherTab" } : status,
);
mount(Hud, { target: document.getElementById("app")!, props: { hud } });
notify();

// 3時間ぶりに開いた扱い → 「おかえり」
game.advance(now);
s.fever.active = [{ kind: "frenzy", endsAt: s.now + 42_000 }];
// 工程スペシャルも重ねて、コンボの札も見えるように
s.fever.specials = [{ stage: "transport", mul: 2.3, endsAt: s.now + 25_000 }];
s.fever.spot = { layer: "bedrock", u: 0.4, v: 0.5, expiresAt: s.now + 10_000 };
const loop = () => {
  game.advance(Date.now());
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
document.title = "ready";
