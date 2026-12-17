// 家の中の部屋の絵：背景に、置いた家具（壁3枠・床3枠）と猫を重ねる。純粋（時刻を引数で受け取る）。
// 画面（HouseRoom.svelte）は compose の RGBA を小さな canvas に描いて、CSS で拡大する。
import { toRgba } from "../art/build";
import { getSprite } from "../art/registry";
import { catSpriteName } from "../art/sprites/cat-look";
import { ROOM_FLOOR_Y, ROOM_H, ROOM_W } from "../art/sprites/house";
import type { Content } from "../content";
import { placedIn } from "../core/house";
import type { GameState } from "../core/types";

export { ROOM_H, ROOM_W };

export interface RoomPiece {
  name: string;
  frame: number;
  x: number;
  y: number;
  /** 左右を反転して描く（猫が左へ歩くとき）。 */
  flip?: boolean;
}

/** 壁の枠（16x16 の左上）。右上は窓なので空ける。 */
export const WALL_SLOTS = [
  { x: 22, y: 22 },
  { x: 66, y: 22 },
  { x: 110, y: 22 },
] as const;
/** 床の枠（24x24 の左上。下の端が床の奥の線にそろう）。 */
export const FLOOR_SLOTS = [
  { x: 14, y: ROOM_FLOOR_Y + 4 },
  { x: 84, y: ROOM_FLOOR_Y + 4 },
  { x: 154, y: ROOM_FLOOR_Y + 4 },
] as const;
/** 猫が歩く手前の床（16x16 の上端）と、歩く左右の端。 */
const CAT_Y = ROOM_H - 20;
const CAT_X_MIN = 8;
const CAT_X_MAX = ROOM_W - 24;
/** 猫の歩く速さ（絵の px/秒）。 */
const CAT_SPEED = 14;

function frameAt(name: string, time: number): number {
  const def = getSprite(name);
  if (def.fps <= 0 || def.frames.length < 2) return 0;
  return Math.floor(time * def.fps) % def.frames.length;
}

/** 部屋に描くもの（奥から順）。time は秒。 */
export function roomPieces(s: GameState, c: Content, time: number): RoomPiece[] {
  const out: RoomPiece[] = [{ name: "house-room", frame: 0, x: 0, y: 0 }];
  const put = (id: string, at: { x: number; y: number }) => {
    const name = `furniture-${id}`;
    out.push({ name, frame: frameAt(name, time), x: at.x, y: at.y });
  };
  placedIn(s, c, "wall").forEach((d, i) => {
    const at = WALL_SLOTS[i];
    if (at) put(d.id, at);
  });
  let cushion: { x: number; y: number } | null = null;
  placedIn(s, c, "floor").forEach((d, i) => {
    const at = FLOOR_SLOTS[i];
    if (!at) return;
    put(d.id, at);
    if (d.id === "cushion") cushion = at;
  });
  const { coat, collar } = s.house;
  const on = cushion as { x: number; y: number } | null;
  if (on) {
    // クッションがあれば、猫はその上で寝る
    const name = catSpriteName("sleep", coat, collar);
    out.push({ name, frame: frameAt(name, time), x: on.x + 4, y: on.y + 6 });
  } else {
    // なければ手前の床を行ったり来たり
    const span = CAT_X_MAX - CAT_X_MIN;
    const d = (time * CAT_SPEED) % (span * 2);
    const right = d < span;
    const name = catSpriteName("walk", coat, collar);
    out.push({
      name,
      frame: frameAt(name, time),
      x: Math.round(CAT_X_MIN + (right ? d : span * 2 - d)),
      y: CAT_Y,
      flip: !right,
    });
  }
  return out;
}

/**
 * こまの RGBA（名前とこまで覚える）。部屋を開いているあいだ 10Hz で描き直すので、毎回スプライトの
 * 文字から色に直すと背景だけで 2 万点ぶんになる。覚えるのは部屋の背景・家具・猫の見た目のこまだけ。
 * 返した配列は書きかえない（compose は読むだけ）。
 */
const frames = new Map<string, Uint8ClampedArray>();
function rgbaOf(def: ReturnType<typeof getSprite>, frame: number): Uint8ClampedArray {
  const key = `${def.name}#${frame}`;
  let px = frames.get(key);
  if (!px) {
    px = toRgba(def, frame);
    frames.set(key, px);
  }
  return px;
}

/**
 * 重ねた絵（ROOM_W x ROOM_H の RGBA）。透明でないところだけ上書きする。毎回新しい配列を返す
 * （ImageData にそのまま渡せる。写さなくてよい）。
 */
export function compose(pieces: readonly RoomPiece[]): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(ROOM_W * ROOM_H * 4);
  for (const p of pieces) {
    const def = getSprite(p.name);
    const src = rgbaOf(def, p.frame);
    for (let y = 0; y < def.h; y++) {
      const ty = p.y + y;
      if (ty < 0 || ty >= ROOM_H) continue;
      for (let x = 0; x < def.w; x++) {
        const sx = p.flip ? def.w - 1 - x : x;
        const i = (y * def.w + sx) * 4;
        if (src[i + 3] === 0) continue;
        const tx = p.x + x;
        if (tx < 0 || tx >= ROOM_W) continue;
        const o = (ty * ROOM_W + tx) * 4;
        out[o] = src[i]!;
        out[o + 1] = src[i + 1]!;
        out[o + 2] = src[i + 2]!;
        out[o + 3] = 255;
      }
    }
  }
  return out;
}
