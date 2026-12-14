// 家の中（家具と猫の見た目）のセーブの欄。無ければ（古いセーブ）家具なし・茶トラ。壊れた値は直す（セーブごとは捨てない）。
// 版は上げない（工場都市と同じ決め事）：これまで公開したどのページも、知らない欄 house を読み込み（{ ...raw }）でも
// 移転（決まった欄だけ差し替える）でも書き込み（JSON.stringify(state)）でもそのまま持ち運ぶので、古いページで
// 遊んだり移転したりしても家具は消えない（save/house.test.ts）。
import { CAT_COATS, CAT_COLLARS, HOUSE, furniture as FURNITURE } from "../content/house";
import type { FurnitureDef } from "../content/types";
import { newHouse } from "../core/state";
import type { HouseState } from "../core/types";

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * 持っている家具は知っている id だけを1つずつ（重なりは捨てる）。置いている家具は持っているものだけを1つずつ、
 * 場所ごとに枠の数まで。毛色・首輪は知っている id で、そのときの家具の数で選べるものだけ（でなければ既定）。
 */
export function houseFromSave(
  x: unknown,
  furniture: readonly FurnitureDef[] = FURNITURE,
): HouseState {
  const out = newHouse();
  if (!isObj(x)) return out;
  const known = new Map(furniture.map((f) => [f.id, f]));
  if (Array.isArray(x.owned)) {
    for (const id of x.owned) {
      if (typeof id === "string" && known.has(id) && !out.owned.includes(id)) out.owned.push(id);
    }
  }
  if (Array.isArray(x.placed)) {
    const used = { wall: 0, floor: 0 };
    for (const id of x.placed) {
      if (typeof id !== "string" || !out.owned.includes(id) || out.placed.includes(id)) continue;
      const spot = known.get(id)!.spot;
      if (used[spot] >= HOUSE.slots[spot]) continue;
      used[spot]++;
      out.placed.push(id);
    }
  }
  const n = out.owned.length;
  const pick = (list: readonly { id: string; need: number }[], v: unknown, fallback: string) =>
    list.some((d) => d.id === v && n >= d.need) ? (v as string) : fallback;
  out.coat = pick(CAT_COATS, x.coat, out.coat);
  out.collar = pick(CAT_COLLARS, x.collar, out.collar);
  // 案内を見た段階：0..2 の整数だけ（ほかは 0：もう一度案内する）
  if (typeof x.seen === "number" && Number.isInteger(x.seen) && x.seen >= 0 && x.seen <= 2)
    out.seen = x.seen;
  return out;
}
