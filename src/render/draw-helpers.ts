// 描画の小さな道具：ドット絵・敷きつめる絵・四角・文字・矢印を、地図のどの部品も同じ作り方で作る。
// 地図の部品（scene-*.ts）には依存しない。
import { Sprite, Text, Texture, TilingSprite, type Graphics } from "pixi.js";
import { PX } from "./scene-logic";
import type { Rect } from "./world";

const FONT = '"DotGothic16", monospace';
/** 文字のふちと、矢印の影の色。 */
const OUTLINE = 0x120e09;

/** ドット絵 1 枚（PX 倍）。anchor は絵の中の、位置を合わせる点（0..1。書かなければ左上）。 */
export function pixelSprite(texture: Texture, anchorX = 0, anchorY = anchorX): Sprite {
  const s = new Sprite(texture);
  s.anchor.set(anchorX, anchorY);
  s.scale.set(PX);
  return s;
}

/** 四角 r に敷きつめたドット絵（PX 倍）。 */
export function pixelTiles(texture: Texture, r: Rect): TilingSprite {
  const tiles = new TilingSprite({
    texture,
    width: r.w,
    height: r.h,
    tileScale: { x: PX, y: PX },
  });
  tiles.position.set(r.x, r.y);
  return tiles;
}

/** 一色の四角（place で場所と大きさを決める）。 */
export function rectSprite(color: number, alpha = 1): Sprite {
  const s = new Sprite(Texture.WHITE);
  s.tint = color;
  s.alpha = alpha;
  return s;
}

export function place(s: Sprite | TilingSprite, r: Rect): void {
  s.position.set(r.x, r.y);
  s.width = r.w;
  s.height = r.h;
}

/** ふちの付いた文字。 */
export function label(text: string, size: number, fill: number): Text {
  const tx = new Text({
    text,
    style: {
      fontFamily: FONT,
      fontSize: size,
      fill,
      stroke: { color: OUTLINE, width: 4 },
    },
  });
  tx.resolution = 2;
  return tx;
}

/** 明るさを f 倍にした色。 */
export function shade(rgb: number, f: number): number {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return (ch((rgb >> 16) & 255) << 16) | (ch((rgb >> 8) & 255) << 8) | ch(rgb & 255);
}

/** 右向きの矢印のドット（中心からのドット単位の x, y, w, h）：軸と、7・5・3・1 段の先。 */
const ARROW_RIGHT: ReadonlyArray<readonly [number, number, number, number]> = [
  [-5, -1, 6, 2],
  [1, -4, 1, 8],
  [2, -3, 1, 6],
  [3, -2, 1, 4],
  [4, -1, 1, 2],
];
/** ドットの矢印（PX 倍、1 ドットの影付き）。(cx, cy) が中心。 */
export function drawArrow(
  g: Graphics,
  cx: number,
  cy: number,
  dir: "right" | "up",
  color: number,
): void {
  // 上向きは右向きを 90° 回す：(x, y) → (y, −x)
  const cells = ARROW_RIGHT.map(([x, y, w, h]) =>
    dir === "right" ? ([x, y, w, h] as const) : ([y, -(x + w), h, w] as const),
  );
  for (const [ox, fill] of [
    [PX, OUTLINE],
    [0, color],
  ] as const) {
    for (const [x, y, w, h] of cells) {
      g.rect(cx + x * PX + ox, cy + y * PX + ox, w * PX, h * PX).fill(fill);
    }
  }
}
