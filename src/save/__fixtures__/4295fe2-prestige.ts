// 4295fe2（feat/v1。2026-12-13 に gh-pages 59f0092 として公開中の版）の src/core/prestige.ts の relocate を写したもの。
// その版のページで移転したとき、この版の欄（工場都市：Ruling AW）が残るかを確かめるテスト専用（save/city.test.ts）。
// 手を入れないこと。変えたのは import の道のりだけ。呼んでいる craft・guide・worm はその版から変わっていない
// （state.ts は newCity を足しただけで、移転は fresh の決まった欄しか写さない）。
import { BALANCE } from "../../content";
import { resetCraftForRelocation } from "../../core/craft";
import { finishGuide } from "../../core/guide";
import { newGame } from "../../core/state";
import type { GameState } from "../../core/types";
import { resetWormsForRelocation } from "../../core/worm";

export function blueprintsFor(earnedAllTime: number): number {
  if (!(earnedAllTime > 0) || !Number.isFinite(earnedAllTime)) return 0;
  return Math.floor(Math.cbrt(earnedAllTime / BALANCE.blueprintDivisor));
}

export function pendingBlueprints(s: GameState): number {
  return Math.max(0, blueprintsFor(s.earnedAllTime) - s.blueprints.total);
}

/** 移転する。得た設計図の枚数を返す（0 なら何もしない）。 */
export function relocate(s: GameState): number {
  if (pendingBlueprints(s) <= 0) return 0;
  // ワーム（C6）は移転の前に倒して受け取る（稼いだ額に入るので、設計図が増えることもある）
  resetWormsForRelocation(s);
  const gained = pendingBlueprints(s);
  const fresh = newGame(s.now);
  s.money = fresh.money;
  s.earnedThisRun = fresh.earnedThisRun;
  s.depth = fresh.depth;
  s.machines = fresh.machines;
  s.nextMachineId = fresh.nextMachineId;
  s.upgrades = fresh.upgrades;
  // 層の設定（オーバークロック・モジュールの枠）も、お金で買ったものと同じく消える
  s.layerSettings = fresh.layerSettings;
  // 工房・部品・部品の強化（I6）も消える。季節の鉱石（C13）は残る
  resetCraftForRelocation(s);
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
