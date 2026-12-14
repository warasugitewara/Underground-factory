// 家の中の画面（HouseRoom.svelte）に出すもの。純粋：状態と中身から、家具の行・枠の数・猫の見た目の選択肢を作る。
import { t, type Content, type FurnitureSpot } from "../content";
import { CAT_COATS, CAT_COLLARS, HOUSE } from "../content/house";
import { furnitureOpen, hasFreeSlot, lookUnlocked, ownedFurniture, placedIn } from "../core/house";
import { formatJa } from "../core/numbers";
import type { GameState } from "../core/types";

export interface FurnitureRow {
  id: string;
  spot: FurnitureSpot;
  /** まだ見せない家具（次に買える2つより先）は名前と特典を「？？？」にする。 */
  hidden: boolean;
  name: string;
  /** 置いたときの特典（「置くと：…」）。 */
  bonus: string;
  cost: string;
  owned: boolean;
  placed: boolean;
  /** 買える（まだ持っていなくて、お金が足りる）。 */
  canBuy: boolean;
  /** 置ける（持っていて、置いていなくて、その場所に空いた枠がある）。 */
  canPlace: boolean;
  /** 持っていて置いていないが、その場所の枠がいっぱい。 */
  full: boolean;
}

export interface LookOption {
  id: string;
  name: string;
  unlocked: boolean;
  selected: boolean;
  /** 選べないときの「家具n個で」。 */
  lock: string;
}

export interface HouseView {
  /** 家具を買えるか（2周目から）。買えないあいだは locked の文を出す。 */
  open: boolean;
  locked: string | null;
  /** 「家具 n/12個 所持ボーナス：全体の生産 +n%」。 */
  owned: string;
  /** 「壁 n/3・床 n/3」。 */
  slots: string;
  rows: FurnitureRow[];
  coats: LookOption[];
  collars: LookOption[];
}

/** 買っていない家具のうち、先頭（安い順）から何個まで名前を見せるか。 */
const SHOW_AHEAD = 2;

export function buildHouseView(s: GameState, c: Content): HouseView {
  const n = ownedFurniture(s, c);
  const open = furnitureOpen(s);
  const pct = Math.round(HOUSE.ownedBonus * 100 * n * 10) / 10;
  let ahead = 0;
  const rows = c.furniture.map((f): FurnitureRow => {
    const owned = s.house.owned.includes(f.id);
    const placed = owned && s.house.placed.includes(f.id);
    const hidden = !owned && ahead++ >= SHOW_AHEAD;
    const free = hasFreeSlot(s, c, f.spot);
    return {
      id: f.id,
      spot: f.spot,
      hidden,
      name: hidden ? t("ui.house.unknown") : t(`furniture.${f.id}.name`),
      bonus: hidden
        ? t("ui.house.unknown")
        : t("ui.house.placedBonus", { desc: t(`furniture.${f.id}.desc`) }),
      cost: `${formatJa(f.cost)} G`,
      owned,
      placed,
      canBuy: open && !owned && s.money >= f.cost,
      canPlace: owned && !placed && free,
      full: owned && !placed && !free,
    };
  });
  const look = (kind: "coat" | "collar", list: readonly { id: string; need: number }[]) =>
    list.map((x): LookOption => ({
      id: x.id,
      name: t(`${kind}.${x.id}`),
      unlocked: lookUnlocked(s, c, kind, x.id),
      selected: s.house[kind] === x.id,
      lock: t("ui.house.need", { n: x.need }),
    }));
  return {
    open,
    locked: open ? null : t("ui.house.locked"),
    owned: t("ui.house.owned", { n, total: c.furniture.length, pct }),
    slots: t("ui.house.slots", {
      wall: placedIn(s, c, "wall").length,
      wallMax: HOUSE.slots.wall,
      floor: placedIn(s, c, "floor").length,
      floorMax: HOUSE.slots.floor,
    }),
    rows,
    coats: look("coat", CAT_COATS),
    collars: look("collar", CAT_COLLARS),
  };
}
