// 開発用プレビュー（scene-preview.html から読み込む）。本番ビルドには含まれない。
// 本物の Game（Task 13）の代わりに、newGame() から作った小さな GameLike でマップを動かす。
// URL 引数：?depth=165 ?mood=80 ?view=top|frontier|overview ?fresh=1（何も買っていない新しいゲーム）
import { CONTENT } from "../content";
import { buyMachine, click } from "../core/actions";
import { computeRates } from "../core/rates";
import { newGame } from "../core/state";
import type { GameLike } from "./map-view";
import { createScene } from "./scene";

const q = new URLSearchParams(location.search);
const s = newGame(0);
const fresh = q.get("fresh") === "1";
s.depth = Number(q.get("depth") ?? (fresh ? 0 : 165));
if (!fresh) {
  s.money = 1e12;
  const buy = (type: string, layer: string, n: number) => {
    for (let i = 0; i < n; i++) buyMachine(s, CONTENT, type, layer);
  };
  // 表土：運搬が足りない（手前に鉱石が溜まる）
  buy("drill", "topsoil", 8);
  buy("belt", "topsoil", 2);
  // 岩盤：精錬あり、電力あり
  buy("drill", "bedrock", 5);
  buy("belt", "bedrock", 6);
  buy("smelter", "bedrock", 3);
  buy("gen-coal", "bedrock", 2);
  // 鉄鉱層：ドリルが多く（18 台を超えた分は「×N」）、トロッコが少し
  buy("drill-fast", "iron", 2);
  buy("drill", "iron", 20);
  buy("cart", "iron", 2);
  // 地上と最前線
  buy("ship-depot", "surface", 12);
  buy("digger", "frontier", 3);
}
s.money = fresh ? 0 : 123_456;
s.cat.mood = Number(q.get("mood") ?? 80);
if (!fresh)
  s.fever.spot = { layer: "topsoil", u: 0.12, v: 0.55, expiresAt: Number.MAX_SAFE_INTEGER };

const listeners = new Map<string, Set<(...a: unknown[]) => void>>();
const emit = (ev: string, ...a: unknown[]) => listeners.get(ev)?.forEach((cb) => cb(...a));
const game: GameLike = {
  state: s,
  rates: () => computeRates(s, CONTENT),
  click() {
    const r = click(s, CONTENT);
    emit("click", r);
    return r;
  },
  claimFever: () => null,
  on(ev, cb) {
    let set = listeners.get(ev);
    if (!set) listeners.set(ev, (set = new Set()));
    set.add(cb);
    return () => set.delete(cb);
  },
};

const map = await createScene(document.getElementById("map")!, game, CONTENT);

let last = performance.now();
const loop = (now: number) => {
  s.now += now - last;
  last = now;
  emit("tick");
  map.render(now);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
const view = q.get("view");
if (view === "top") map.jumpToDepth(0);
else if (view === "frontier") map.jumpToFrontier();
else if (view === "overview") map.zoomBy(0.5);
(window as unknown as { __map: typeof map }).__map = map;
document.title = "ready";
