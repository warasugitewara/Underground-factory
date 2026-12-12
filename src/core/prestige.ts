import { BALANCE } from "../content";
import { finishGuide } from "./guide";
import { newGame } from "./state";
import type { GameState } from "./types";

export function blueprintsFor(earnedAllTime: number): number {
  if (!(earnedAllTime > 0) || !Number.isFinite(earnedAllTime)) return 0;
  return Math.floor(Math.cbrt(earnedAllTime / BALANCE.blueprintDivisor));
}

export function pendingBlueprints(s: GameState): number {
  return Math.max(0, blueprintsFor(s.earnedAllTime) - s.blueprints.total);
}

/** 移転する。得た設計図の枚数を返す（0 なら何もしない）。 */
export function relocate(s: GameState): number {
  const gained = pendingBlueprints(s);
  if (gained <= 0) return 0;
  const fresh = newGame(s.now);
  s.money = fresh.money;
  s.earnedThisRun = fresh.earnedThisRun;
  s.depth = fresh.depth;
  s.machines = fresh.machines;
  s.nextMachineId = fresh.nextMachineId;
  s.upgrades = fresh.upgrades;
  // 層の設定（オーバークロック・モジュールの枠）も、お金で買ったものと同じく消える
  s.layerSettings = fresh.layerSettings;
  s.fever = fresh.fever;
  s.blueprints.total += gained;
  s.blueprints.unspent += gained;
  s.stats.relocations++;
  // この移転の記録（Ruling BC）だけ 0 に戻す。全体の記録は残す
  s.stats.runPlayMs = 0;
  s.stats.runAwayMs = 0;
  // 移転しても、はじめての案内は出し直さない
  finishGuide(s);
  return gained;
}
