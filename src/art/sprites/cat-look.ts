// 猫の見た目（家の中で選ぶ毛色と首輪）。形は cat.ts の姿勢のまま、毛の3色（C・c・d）を差し替え、
// 首輪を頭の左下に巻く。いつもの見た目（茶トラ・首輪なし）は cat-<姿勢> そのもの。ほかは使うときに作って覚える
// （毛色×首輪×姿勢を全部は作らない）。
import type { CatCoat, CatCollar } from "../../content/house";
import { OUTLINE } from "../palette";
import type { SpriteDef } from "../types";
import { make, type Canvas } from "./draw";
import { CAT_POSES, type CatPose } from "./cat";

/** 毛色ごとの3色（明・中・暗）と、目の色（黒い毛では目が見えないので明るく）。 */
const COAT_COLORS: Record<CatCoat, { fur: [string, string, string]; eye?: string }> = {
  tabby: { fur: ["#e6b074", "#c98b4f", "#8f5a2c"] },
  black: { fur: ["#4f4a56", "#33303a", "#1f1d24"], eye: "#e6c84a" },
  white: { fur: ["#fbf7ef", "#e2dbce", "#b0a796"] },
  gray: { fur: ["#bfc3cb", "#8e929b", "#5e626c"] },
  cream: { fur: ["#f8e2b8", "#e6c48f", "#b99461"] },
  gold: { fur: ["#fff0a8", "#f2c94c", "#b8892a"] },
};

/** 首輪の色（パレットのキー）。bell は金の首輪に鈴。 */
const COLLAR_KEYS: Record<Exclude<CatCollar, "none">, { band: string; bell?: string }> = {
  red: { band: "R" },
  blue: { band: "L" },
  bell: { band: "a", bell: "A" },
};

// in ではなく Object.hasOwn（"constructor" など Object の持ち物の名前を毛色と取りちがえない）
const isCoat = (x: string): x is CatCoat => Object.hasOwn(COAT_COLORS, x);
const isCollar = (x: string): x is keyof typeof COLLAR_KEYS => Object.hasOwn(COLLAR_KEYS, x);

/** 姿勢 pose・毛色 coat・首輪 collar の猫のスプライト名（いつもの見た目なら cat-<姿勢>）。 */
export function catSpriteName(pose: CatPose, coat = "tabby", collar = "none"): string {
  const c = isCoat(coat) ? coat : "tabby";
  const k = isCollar(collar) ? collar : "none";
  return c === "tabby" && k === "none" ? `cat-${pose}` : `cat-${pose}~${c}~${k}`;
}

function collarOn(c: Canvas, pose: CatPose, i: number, collar: string): void {
  if (!isCollar(collar)) return;
  const { band, bell } = COLLAR_KEYS[collar];
  const [x, y] = CAT_POSES[pose].neck(i);
  c.hline(x, y, 3, band);
  if (!bell) return;
  // 鈴は首輪の下にさげる。下が体の外（縁取りや透明）なら首輪の真ん中に付ける（形を変えない）
  const below = c.get(x + 1, y + 1);
  c.px(x + 1, below === "." || below === OUTLINE ? y : y + 1, bell);
}

const cache = new Map<string, SpriteDef>();

/** 毛色と首輪をつけた猫のスプライト（名前は catSpriteName と同じ）。作ったものは覚えておく。 */
export function catLookSprite(pose: CatPose, coat = "tabby", collar = "none"): SpriteDef {
  const name = catSpriteName(pose, coat, collar);
  const hit = cache.get(name);
  if (hit) return hit;
  const p = CAT_POSES[pose];
  const { fur, eye } = COAT_COLORS[isCoat(coat) ? coat : "tabby"];
  const def = make(name, 16, 16, p.n, p.fps, (c, i) => {
    p.draw(c, i);
    collarOn(c, pose, i, collar);
  });
  def.palette = { ...def.palette, C: fur[0], c: fur[1], d: fur[2] };
  if (eye) def.palette.e = eye;
  cache.set(name, def);
  return def;
}
