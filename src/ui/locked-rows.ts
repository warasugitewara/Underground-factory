// ショップの「？？？」の行（まだ開いていないもの）：何がそろえば開くかを、近いものから何件か見せる。
// 純粋（DOM に触らない）。
import { t } from "../content";
import type { Content, Unlock } from "../content";
import { isUnlocked } from "../core/dig";
import type { GameState } from "../core/types";
import { nameOf } from "./text";

/** 未解放の項目は、近いものから何件まで「？？？」で見せるか。 */
const LOCKED_PREVIEW = 3;

export interface LockedRow {
  id: string;
  text: string;
}

/** 未解放の条件。もうそろっている設計図アップグレードは書かない（足りないものだけ）。 */
function lockText(u: Unlock | undefined, s: GameState, c: Content): string {
  const parts: string[] = [];
  if (u?.depth) parts.push(t("ui.lock.depth", { depth: u.depth }));
  if (u?.machine) {
    const { id, count } = u.machine;
    parts.push(t("ui.lock.machine", { name: nameOf(c.machines, id), count }));
  }
  if (u?.blueprintUpgrade && !s.blueprints.upgrades.includes(u.blueprintUpgrade)) {
    parts.push(t("ui.lock.blueprint", { name: nameOf(c.blueprintUpgrades, u.blueprintUpgrade) }));
  }
  if (u?.achievements !== undefined) parts.push(t("ui.lock.achievements", { n: u.achievements }));
  // 移転の回数は、そろっていれば書かない（2周目からの強化で、毎回「移転1回」と出さない）
  if (u?.relocations !== undefined && !(s.stats.relocations >= u.relocations)) {
    parts.push(t("ui.lock.relocations", { n: u.relocations }));
  }
  if (u?.stageUnits) {
    parts.push(
      t("ui.lock.stageUnits", {
        stage: t(`stage.${u.stageUnits.stage}`),
        count: u.stageUnits.count,
      }),
    );
  }
  return t("ui.locked", { cond: parts.join(t("ui.lock.join")) });
}

/**
 * 未解放の見せる順：深さの近いものから。深さの無い、台数の要るもの（熟練：Ruling AX）は深さの後ろに、
 * 要る台数の少ない順で。実績の数だけで開くもの（子猫）は深さで並べられないので、いちばん後ろに回す
 * （先頭に並ぶと、近い深さで開くものが見えなくなる）。
 */
function previewOrder(u: Unlock | undefined): number {
  if (u?.depth === undefined && u?.achievements !== undefined) return Number.MAX_VALUE;
  if (u?.depth === undefined && u?.stageUnits) return STAGE_UNITS_ORDER + u.stageUnits.count;
  return u?.depth ?? 0;
}
/** 台数で開くものを、どの深さよりも後ろに並べるための下駄。 */
const STAGE_UNITS_ORDER = 1e12;

/**
 * まだ「？？？」の一覧にも出さないもの（unlock.hidden：エンドコンテンツ）。深さ以外の条件
 * （設計図アップグレード・移転の回数）がそろうまで隠す。そろえば、あとは深さを待つものとして見せる。
 */
function secret(u: Unlock | undefined, s: GameState): boolean {
  if (!u?.hidden) return false;
  if (u.blueprintUpgrade !== undefined && !s.blueprints.upgrades.includes(u.blueprintUpgrade)) {
    return true;
  }
  return u.relocations !== undefined && !(s.stats.relocations >= u.relocations);
}

/** defs のうちまだ開いていないものの「？？？」の行（近いものから LOCKED_PREVIEW 件まで）。 */
export function lockedPreview(
  defs: readonly { id: string; unlock?: Unlock }[],
  s: GameState,
  c: Content,
): LockedRow[] {
  return defs
    .filter((d) => !isUnlocked(d.unlock, s) && !secret(d.unlock, s))
    .sort((a, b) => previewOrder(a.unlock) - previewOrder(b.unlock))
    .slice(0, LOCKED_PREVIEW)
    .map((d) => ({ id: d.id, text: lockText(d.unlock, s, c) }));
}
