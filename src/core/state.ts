import { BALANCE } from "../content";
import { newGuide } from "./guide";
import { BALANCE_REV, SAVE_VERSION, type GameState } from "./types";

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
  };
}
