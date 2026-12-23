// 開発用プレビュー（art-preview.html から読み込む）。本番ビルドには含まれない。
import { CONTENT } from "../content";
import { toRgba } from "./build";
import { toHex } from "./color";
import { allSprites, getSprite, tintOre } from "./registry";
import type { SpriteDef } from "./types";

const SCALE = 4;

function figure(def: SpriteDef, label: string): HTMLElement {
  const fig = document.createElement("figure");
  const frames = document.createElement("div");
  frames.className = "frames";
  for (let i = 0; i < def.frames.length; i++) {
    const cv = document.createElement("canvas");
    cv.width = def.w;
    cv.height = def.h;
    cv.style.width = `${def.w * SCALE}px`;
    cv.style.height = `${def.h * SCALE}px`;
    const ctx = cv.getContext("2d")!;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(toRgba(def, i)), def.w, def.h), 0, 0);
    frames.append(cv);
  }
  const cap = document.createElement("figcaption");
  cap.textContent = `${label} ${def.w}x${def.h} x${def.frames.length}`;
  fig.append(frames, cap);
  return fig;
}

const root = document.getElementById("root")!;
const row = (): HTMLElement => {
  const r = document.createElement("div");
  r.className = "row";
  root.append(r);
  return r;
};

const groups: SpriteDef[][] = [[], [], [], []];
for (const s of allSprites()) {
  if (s.name.startsWith("ground-")) groups[3]!.push(s);
  else if (s.w === 32) groups[0]!.push(s);
  else if (
    s.name.startsWith("cat-") ||
    ["ore", "ingot", "fever-vein", "dig-face", "dig-pick", "warn"].includes(s.name)
  )
    groups[2]!.push(s);
  else groups[1]!.push(s);
}
for (const g of groups) {
  const r = row();
  for (const s of g) r.append(figure(s, s.name));
}
const tints = row();
for (const l of CONTENT.layers) {
  const hex = toHex(l.color);
  tints.append(figure(tintOre(getSprite("ore"), hex), `ore ${l.id}`));
  tints.append(figure(tintOre(getSprite("ingot"), hex), `ingot ${l.id}`));
}
document.title = "ready";
