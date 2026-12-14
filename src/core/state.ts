import { BALANCE } from "../content";
import { newGuide } from "./guide";
import {
  BALANCE_REV,
  SAVE_VERSION,
  type CityState,
  type CraftState,
  type HouseState,
  type GameState,
  type WormState,
} from "./types";

/** 新規ゲーム。nextMachineId は 1 から採番する。cat.lastFedAt = 0 は「未給餌」を表す。 */
export function newGame(now: number): GameState {
  return {
    version: SAVE_VERSION,
    now,
    savedAt: now,
    money: 0,
    earnedThisRun: 0,
    earnedAllTime: 0,
    depth: 0,
    oreMinedAllTime: 0,
    machines: [],
    nextMachineId: 1,
    upgrades: [],
    machineLevels: {},
    cat: {
      mood: 100,
      points: 0,
      pointProgress: 0,
      lastFedAt: 0,
      upgrades: [],
      nextFindAt: now + BALANCE.catFindIntervalMs[0],
    },
    blueprints: { total: 0, unspent: 0, upgrades: [] },
    achievements: [],
    fever: { nextSpawnAt: now + 180_000, spot: null, active: [], specials: [] },
    stats: {
      clicks: 0,
      relocations: 0,
      feversClaimed: 0,
      playMs: 0,
      awayMs: 0,
      awayLongestMs: 0,
      awayEarned: 0,
      runPlayMs: 0,
      runAwayMs: 0,
    },
    balanceRev: BALANCE_REV,
    guide: newGuide(),
    layerSettings: {},
    worms: newWorms(now),
    seasons: { found: [], progress: 0 },
    craft: newCraft(),
    city: newCity(),
    house: newHouse(),
  };
}

/** ワームの欄の既定値（巣穴はまだ無い）。 */
export function newWorms(now: number): WormState {
  return {
    nest: false,
    calling: false,
    list: [],
    nextSpawnAt: now,
    nextId: 1,
    popped: 0,
    goldenPopped: 0,
  };
}

/** 工房の欄の既定値（まだ建てていない）。 */
export function newCraft(): CraftState {
  return { level: 0, make: [], stock: {}, upgrades: [] };
}

/** 工場都市の欄の既定値（まだ何も建てていない）。 */
export function newCity(): CityState {
  return { built: 0, poured: 0, clearedAtPlayMs: null, bestClearMs: null };
}

/** 家の中の既定値（家具なし、茶トラで首輪なし）。 */
export function newHouse(): HouseState {
  return { owned: [], placed: [], coat: "tabby", collar: "none", seen: 0 };
}
