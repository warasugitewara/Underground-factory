// 家の中（猫小屋の中）：家具を買って持つ（所持ボーナス）・壁と床の枠に置く（設置ボーナス）・猫の見た目を選ぶ。
// 家具と見た目は移転しても残る。純粋（時計・乱数・DOM に触らない）。
import type { Content, Effect, FurnitureDef, FurnitureSpot } from "../content";
import { CAT_COATS, CAT_COLLARS, HOUSE } from "../content/house";
import type { GameState } from "./types";

/**
 * 家具を買えるか：2周目（移転1回）から。はじめての周回の速さ（バランスのテスト）を変えないため
 * （工場都市と同じ。家に入って猫の見た目を選ぶのは、はじめからできる）。一度買ったらそのあとも開いている。
 */
export function furnitureOpen(s: GameState): boolean {
  return s.stats.relocations >= 1 || s.house.owned.length > 0;
}

/**
 * 家に入れることを知らせるか：まだ家に入ったことがない、または家具を買えるようになってからまだ入っていない。
 * 地図の猫小屋の目印と、猫の世話の「家に入る」の印に使う。
 */
export function houseNews(s: GameState): boolean {
  return s.house.seen < (furnitureOpen(s) ? 2 : 1);
}

/** 家に入った：案内を見たことにする。変わったら true。 */
export function visitHouse(s: GameState): boolean {
  const next = Math.max(s.house.seen, furnitureOpen(s) ? 2 : 1);
  if (next === s.house.seen) return false;
  s.house.seen = next;
  return true;
}

/** 家具の定義（知らない id なら undefined）。 */
export function furnitureDef(c: Content, id: string): FurnitureDef | undefined {
  return c.furniture.find((f) => f.id === id);
}

/** 持っている家具の数（知っている家具だけ数える）。 */
export function ownedFurniture(s: GameState, c: Content): number {
  let n = 0;
  for (const id of s.house.owned) if (furnitureDef(c, id)) n++;
  return n;
}

/** 所持ボーナス：全体の生産の倍率（1 + 1% × 持っている家具の数）。 */
export function ownedBonus(s: GameState, c: Content): number {
  return 1 + HOUSE.ownedBonus * ownedFurniture(s, c);
}

/** 置いている家具のうち、場所 spot のもの（左の枠から順に）。 */
export function placedIn(s: GameState, c: Content, spot: FurnitureSpot): FurnitureDef[] {
  const out: FurnitureDef[] = [];
  for (const id of s.house.placed) {
    const d = furnitureDef(c, id);
    if (d && d.spot === spot) out.push(d);
  }
  return out;
}

/** 場所 spot に空いている枠があるか。 */
export function hasFreeSlot(s: GameState, c: Content, spot: FurnitureSpot): boolean {
  return placedIn(s, c, spot).length < HOUSE.slots[spot];
}

/** 家の特典（effects.ts が集める）：所持ボーナス（家具が1つでもあれば）と、置いている家具の設置ボーナス。 */
export function houseEffects(s: GameState, c: Content): Effect[] {
  const out: Effect[] = [];
  const owned = ownedBonus(s, c);
  if (owned > 1) out.push({ target: { kind: "global" }, mul: owned });
  for (const spot of ["wall", "floor"] as const) {
    for (const d of placedIn(s, c, spot)) out.push(...d.effects);
  }
  return out;
}

/** 買っていない家具のうち、並び（安い順）の先頭から何個まで名前を見せるか。それより先は「？？？」で、まだ買えない。 */
export const FURNITURE_SHOW_AHEAD = 2;

/** 家具 id の名前と特典を見せているか（持っているか、買っていないものの先頭から FURNITURE_SHOW_AHEAD 個まで）。 */
export function furnitureShown(s: GameState, c: Content, id: string): boolean {
  let ahead = 0;
  for (const f of c.furniture) {
    if (s.house.owned.includes(f.id)) {
      if (f.id === id) return true;
      continue;
    }
    if (f.id === id) return ahead < FURNITURE_SHOW_AHEAD;
    ahead++;
  }
  return false;
}

/**
 * 家具 id を買う：2周目からで、まだ持っていなくて、名前を見せていて（「？？？」は買えない）、お金が足りれば
 * 払って持つ。その場所に空いた枠があれば、そのまま置く。買えたら true。
 */
export function buyFurniture(s: GameState, c: Content, id: string): boolean {
  const d = furnitureDef(c, id);
  if (!d || !furnitureOpen(s) || s.house.owned.includes(id) || !(s.money >= d.cost)) return false;
  if (!furnitureShown(s, c, id)) return false;
  s.money -= d.cost;
  s.house.owned.push(id);
  if (hasFreeSlot(s, c, d.spot)) s.house.placed.push(id);
  return true;
}

/** 持っている家具 id を、その場所の空いている枠に置く（置いている家具の次の枠へ）。置けたら true。 */
export function placeFurniture(s: GameState, c: Content, id: string): boolean {
  const d = furnitureDef(c, id);
  if (!d || !s.house.owned.includes(id) || s.house.placed.includes(id)) return false;
  if (!hasFreeSlot(s, c, d.spot)) return false;
  s.house.placed.push(id);
  return true;
}

/** 置いている家具 id をしまう（持ったまま。所持ボーナスは残る）。しまえたら true。 */
export function storeFurniture(s: GameState, id: string): boolean {
  const i = s.house.placed.indexOf(id);
  if (i < 0) return false;
  s.house.placed.splice(i, 1);
  return true;
}

/** 毛色・首輪を選べるか（家具がそろっているか）。知らない id なら false。 */
export function lookUnlocked(
  s: GameState,
  c: Content,
  kind: "coat" | "collar",
  id: string,
): boolean {
  const list: readonly { id: string; need: number }[] = kind === "coat" ? CAT_COATS : CAT_COLLARS;
  const def = list.find((x) => x.id === id);
  return !!def && ownedFurniture(s, c) >= def.need;
}

/** 猫の毛色か首輪を変える。選べないもの・いまと同じものなら false。 */
export function setCatLook(s: GameState, c: Content, kind: "coat" | "collar", id: string): boolean {
  if (!lookUnlocked(s, c, kind, id) || s.house[kind] === id) return false;
  s.house[kind] = id;
  return true;
}
