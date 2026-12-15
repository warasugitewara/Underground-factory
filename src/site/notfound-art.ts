// 404 ページの小さな場面（ゲームのドット絵をそのまま SVG にして、CSS だけで動かす）。
// 掘り進んだ坑道の行き止まりで、つるはしが岩を叩き、猫が歩いて来て「何も無いな」と丸くなって寝る。
// 静的なページなので JS もゲーム本体も読み込まない。動きを減らす設定では、寝ている猫の止まった絵だけ。
import { getSprite } from "../art/registry";
import type { SpriteDef } from "../art/types";

/** 場面の大きさ（ドット）。表示は CSS で横幅いっぱい（上限あり）に拡大する。 */
export const SCENE_W = 160;
export const SCENE_H = 64;
/** 床の上端（猫の足もと）。 */
export const FLOOR_Y = 48;
/** 掘削面の左端。ここから右が岩の壁。 */
export const WALL_X = 122;
/** つるはしの絵の左上。こま 2（当たったところ）の刃先が壁の左端に少し食い込む位置（宙に浮いた1本で叩くのはゲームと同じ）。 */
export const PICK_AT = { x: 91, y: 3 } as const;
/** こま 2 の刃先（つるはしの絵の中の位置）。 */
const PICK_TIP = { x: 33, y: 35 } as const;
/** 猫が寝る場所（絵の左上の x）。 */
export const CAT_REST_X = 66;

interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 1 こまを、色ごとに 1 本の path にする（横に続く同じ色をまとめる）。
 * dx は帯の中でのずらし（こまを横に並べるとき）。
 */
export function framePaths(def: SpriteDef, frame: number, dx = 0, crop?: Crop): string {
  const c = crop ?? { x: 0, y: 0, w: def.w, h: def.h };
  const rows = def.frames[frame % def.frames.length]!;
  const byColor = new Map<string, string[]>();
  for (let y = c.y; y < c.y + c.h; y++) {
    const row = rows[y]!;
    let x = c.x;
    while (x < c.x + c.w) {
      const ch = row[x]!;
      const col = ch === "." ? null : def.palette[ch];
      let end = x + 1;
      while (end < c.x + c.w && row[end] === ch) end++;
      if (col) {
        const list = byColor.get(col) ?? [];
        list.push(`M${x - c.x + dx} ${y - c.y}h${end - x}v1h-${end - x}z`);
        byColor.set(col, list);
      }
      x = end;
    }
  }
  return [...byColor].map(([col, d]) => `<path fill="${col}" d="${d.join("")}"/>`).join("");
}

/**
 * 何こまかの絵を横に並べた帯を、1 こま分の窓（入れ子の svg は外を切り取る）から見せる。
 * CSS で帯（.strip）を左へずらすと、こまが切り替わる。
 */
function strip(name: string, x: number, y: number, cls: string, frames?: number[]): string {
  const def = getSprite(name);
  const list = frames ?? def.frames.map((_, i) => i);
  const body = list.map((f, i) => framePaths(def, f, i * def.w)).join("");
  return `<svg class="${cls}" x="${x}" y="${y}" width="${def.w}" height="${def.h}" viewBox="0 0 ${def.w} ${def.h}"><g class="strip">${body}</g></svg>`;
}

/** 場面の SVG（飾りなので読み上げない）。 */
export function notFoundScene(): string {
  const soil = getSprite("ground-topsoil");
  const face = getSprite("dig-face");
  const tiles = Array.from({ length: SCENE_W / soil.w }, (_, i) => i * soil.w);
  const floor = tiles.map((x) => `<use href="#ugf404-soil" x="${x}" y="${FLOOR_Y}"/>`).join("");
  const ceiling = tiles.map((x) => `<use href="#ugf404-soil" x="${x}" y="-8"/>`).join("");
  // 掘削面は左の 40 ドット×床までを、壁として切り出す（きらめきの 2 こまも使う）
  const wallW = SCENE_W - WALL_X;
  const wall = `<svg class="wall" x="${WALL_X}" y="0" width="${wallW}" height="${FLOOR_Y}" viewBox="0 0 ${wallW} ${FLOOR_Y}"><g class="strip">${framePaths(face, 0, 0, { x: 0, y: 0, w: wallW, h: FLOOR_Y })}${framePaths(face, 1, wallW, { x: 0, y: 0, w: wallW, h: FLOOR_Y })}</g></svg>`;
  // 岩のかけら（つるはしが当たったときに飛ぶ）
  const hit = { x: WALL_X - 1, y: PICK_AT.y + PICK_TIP.y };
  const chips = [
    ["#a39c8c", 0],
    ["#7a7468", 1],
    ["#efe6d8", 2],
  ]
    .map(
      ([col, i]) =>
        `<rect class="chip chip${i}" x="${hit.x}" y="${hit.y}" width="1" height="1" fill="${col}"/>`,
    )
    .join("");
  return `<div class="dig404" aria-hidden="true"><svg viewBox="0 0 ${SCENE_W} ${SCENE_H}" shape-rendering="crispEdges" focusable="false">
<defs><g id="ugf404-soil">${framePaths(soil, 0)}</g></defs>
<rect width="${SCENE_W}" height="${SCENE_H}" fill="#0f0c08"/>
<rect y="${FLOOR_Y - 6}" width="${SCENE_W}" height="6" fill="#17140f"/>
${ceiling}${floor}${wall}
${strip("dig-pick", PICK_AT.x, PICK_AT.y, "pick")}
${chips}
<g class="walker">${strip("cat-walk", 0, FLOOR_Y - 16, "walk")}</g>
<g class="sleeper">${strip("cat-sleep", CAT_REST_X, FLOOR_Y - 16, "nap")}</g>
</svg></div>`;
}

/**
 * 場面の動き。何も動かさないときの見た目（寝ている猫・つるはしは振り上げ）を素の値にして、
 * アニメーションはその上に重ねる。prefers-reduced-motion ではアニメーションだけ止める。
 * SVG の中の px は SVG の 1 ドット。
 */
export const NOT_FOUND_CSS = `
.dig404 { margin: 8px 0 20px; max-width: 480px; border: 1px solid var(--line); border-radius: 8px; overflow: hidden; background: #0f0c08; }
.dig404 svg { display: block; width: 100%; height: auto; image-rendering: pixelated; }
.dig404 .walker { opacity: 0; }
.dig404 .chip { opacity: 0; }
@media (prefers-reduced-motion: no-preference) {
  .dig404 .pick .strip { animation: ugf404-pick 2.4s step-end infinite; }
  .dig404 .wall .strip { animation: ugf404-wall 1s steps(2) infinite; }
  .dig404 .walk .strip { animation: ugf404-frames4-16 0.5s steps(4) infinite; }
  .dig404 .nap .strip { animation: ugf404-frames2-16 1.33s steps(2) infinite; }
  .dig404 .walker { animation: ugf404-walk 14s linear infinite; }
  .dig404 .sleeper { animation: ugf404-sleep 14s linear infinite; }
  .dig404 .chip { animation: ugf404-chip 2.4s linear infinite; }
  .dig404 .chip1 { animation-name: ugf404-chip1; }
  .dig404 .chip2 { animation-name: ugf404-chip2; }
}
@keyframes ugf404-wall { to { transform: translateX(-${(SCENE_W - WALL_X) * 2}px); } }
@keyframes ugf404-frames4-16 { to { transform: translateX(-64px); } }
@keyframes ugf404-frames2-16 { to { transform: translateX(-32px); } }
@keyframes ugf404-pick {
  0% { transform: translateX(0); }
  70% { transform: translateX(-40px); }
  80% { transform: translateX(-80px); }
  92% { transform: translateX(-40px); }
  100% { transform: translateX(0); }
}
@keyframes ugf404-walk {
  0% { opacity: 1; transform: translateX(-18px); }
  44% { opacity: 1; transform: translateX(${CAT_REST_X}px); }
  45%, 100% { opacity: 0; transform: translateX(${CAT_REST_X}px); }
}
@keyframes ugf404-sleep {
  0%, 44% { opacity: 0; }
  45%, 94% { opacity: 1; }
  100% { opacity: 0; }
}
@keyframes ugf404-chip {
  0%, 80% { opacity: 0; transform: translate(0, 0); }
  81% { opacity: 1; transform: translate(0, 0); }
  95% { opacity: 1; transform: translate(-6px, -5px); }
  96%, 100% { opacity: 0; }
}
@keyframes ugf404-chip1 {
  0%, 80% { opacity: 0; transform: translate(0, 0); }
  81% { opacity: 1; transform: translate(0, 0); }
  95% { opacity: 1; transform: translate(-9px, -1px); }
  96%, 100% { opacity: 0; }
}
@keyframes ugf404-chip2 {
  0%, 80% { opacity: 0; transform: translate(0, 0); }
  81% { opacity: 1; transform: translate(0, 0); }
  95% { opacity: 1; transform: translate(-4px, -8px); }
  96%, 100% { opacity: 0; }
}
`;
