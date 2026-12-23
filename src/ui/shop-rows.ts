// ショップの「機械」タブの1行（純粋。DOM に触らない）。
import { BALANCE, t } from "../content";
import type { Content, MachineDef, Placement } from "../content";
import { bulkQuote, canPlace, mergeQuote, ownedCount, type BuyAmount } from "../core/actions";
import { unlockedLayers } from "../core/dig";
import { tierCountsAt } from "../core/machine-index";
import { machineGain, mergeGain, type PurchaseGain } from "../core/purchase-gain";
import { ratesFor } from "../core/rates";
import type { MergeTier } from "../core/tier";
import type { GameState } from "../core/types";
import { gainEffect, waitText, type RowEffect } from "./gain-text";
import { digSaveEffect } from "./next-layer";
import { moneyText, nameOf } from "./text";

export { formatGain } from "./gain-text";

/** その層にしか置けない機械（MachineDef.homeLayer）の案内。 */
export interface HomeInfo {
  layer: string;
  /** 「マグマ層専用」 */
  only: string;
  /** 「マグマ層専用（マグマの熱を使う）」 */
  why: string;
  /** 置く層を切り替えるボタンの文字「マグマ層へ」と、その読み上げ。 */
  go: string;
  goLabel: string;
  /** いまの置く層がその層か。 */
  here: boolean;
  /** その層がもう開いているか（切り替えられるか）。 */
  open: boolean;
}

/** 機械の行の「改良型にまとめる」ボタン（その層に同じティアの機械が10台以上あるときだけ）。 */
export interface MergeRow {
  /** まとめた先のティア。 */
  tier: MergeTier;
  /** 「改良型にまとめる（10台→1台）」 */
  label: string;
  /** 押したときにまとめる組の数。 */
  count: number;
  /** まとめる回数「3回」（1回だけのときは無し）。 */
  amountText?: string;
  /** count 組の合計。 */
  costText: string;
  affordable: boolean;
  /** 読み上げ「ベルトコンベアを改良型にまとめる（10台→1台）（1回・200 G）」。 */
  ariaLabel: string;
  /** まとめると何が増えるか。 */
  effect?: RowEffect;
  /** 払えないとき「あと12秒」。 */
  wait?: string;
  /** 掘る速さが増えるとき：次の層までの時間の変わり方。 */
  saved?: RowEffect;
}

export interface MachineRow {
  id: string;
  name: string;
  desc: string;
  /** 置く層（地上・最前線の機械は全体）の台数。 */
  count: number;
  /** buyCount 台の合計。 */
  costText: string;
  affordable: boolean;
  placement: Placement;
  /** 押したときに買う台数。 */
  buyCount: number;
  /** まとめ買いの台数「×37」（1台ずつのときと、最大で1台も買えないときは無し）。 */
  amountText?: string;
  home?: HomeInfo;
  /** buyCount 台買うと何が増えるか（ほかの層専用の機械と猫の機械には無い）。 */
  effect?: RowEffect;
  /** 買えないとき、いまのお金/秒で買えるまでの時間「あと12秒」（収入が無い・長すぎるときは無し）。 */
  wait?: string;
  /** 置く層でまとめられるとき：改良型・上位型にまとめるボタン。 */
  merges?: MergeRow[];
  /** 掘る速さが増えるとき：次の層までの時間の変わり方。 */
  saved?: RowEffect;
}

function homeInfo(s: GameState, c: Content, def: MachineDef, place: string): HomeInfo | undefined {
  const home = def.homeLayer;
  if (home === undefined) return undefined;
  const layer = nameOf(c.layers, home);
  return {
    layer: home,
    only: t("ui.home.only", { layer }),
    why: t("ui.home.why", { layer, why: t(`machine.${def.id}.home`) }),
    go: t("ui.home.go", { layer }),
    goLabel: t("ui.home.goLabel", { layer }),
    here: place === home,
    open: unlockedLayers(s, c).some((l) => l.id === home),
  };
}

/** 掘る速さが増える買い方なら、次の層までの時間の変わり方（上のバーと同じ速さ rates.digMetersPerSec から）。 */
function digSaved(s: GameState, c: Content, g: PurchaseGain): RowEffect | undefined {
  if (!(g.meters > 0)) return undefined;
  return digSaveEffect(s.depth, c, ratesFor(s, c).digMetersPerSec, g.meters);
}

const MERGE_TIERS: readonly MergeTier[] = [2, 3];

/**
 * 置く層 where で def をまとめるボタン（まとめられるティアだけ）。まとめる組の数はまとめ買いの数に従い、
 * まとめられる組の数とお金で減らす。猫の機械と、その層に置けない機械には無い。
 */
function mergeRows(
  s: GameState,
  c: Content,
  def: MachineDef,
  where: string,
  amount: BuyAmount,
): MergeRow[] {
  if (def.stage === "cat" || !canPlace(def, where)) return [];
  const [t1, t2] = tierCountsAt(s, def.id, where);
  const out: MergeRow[] = [];
  for (const tier of MERGE_TIERS) {
    if ((tier === 2 ? t1 : t2) < BALANCE.tierSize) continue;
    const q = mergeQuote(s, c, def, where, tier, amount);
    const label = t(`ui.merge.t${tier}`);
    const costText = moneyText(q.total);
    const gain = mergeGain(s, c, def, where, tier, q.count);
    const effect = gainEffect(gain, c, "merge");
    const saved = digSaved(s, c, gain);
    const wait = q.affordable ? undefined : waitText(q.total, s.money, ratesFor(s, c).moneyPerSec);
    out.push({
      tier,
      label,
      count: q.count,
      ...(q.count > 1 ? { amountText: t("ui.merge.count", { n: q.count }) } : {}),
      costText,
      affordable: q.affordable,
      ariaLabel: t("ui.merge.aria", {
        name: t(def.nameKey),
        what: label,
        n: q.count,
        cost: costText,
      }),
      ...(effect ? { effect } : {}),
      ...(saved ? { saved } : {}),
      ...(wait ? { wait } : {}),
    });
  }
  return out;
}

/**
 * def の行。place は置く層（地上・最前線の機械はそちらに置く）。amount はまとめ買いの数。
 * その層に置けない機械（homeLayer が別の層）は、買えない行として出す。
 */
export function machineRow(
  s: GameState,
  c: Content,
  def: MachineDef,
  place: string,
  amount: BuyAmount,
): MachineRow {
  const where = def.placement === "layer" ? place : def.placement;
  const q = bulkQuote(s, c, def, where, amount);
  const bulk = amount !== 1 && (amount !== "max" || q.affordable);
  const placeable = canPlace(def, where);
  const gain =
    placeable && def.stage !== "cat" ? machineGain(s, c, def, where, q.count) : undefined;
  const effect = gain ? gainEffect(gain, c) : undefined;
  const saved = gain ? digSaved(s, c, gain) : undefined;
  const wait =
    placeable && !q.affordable ? waitText(q.total, s.money, ratesFor(s, c).moneyPerSec) : undefined;
  const home = homeInfo(s, c, def, where);
  const merges = mergeRows(s, c, def, where, amount);
  return {
    id: def.id,
    name: t(def.nameKey),
    desc: t(def.descKey),
    count: ownedCount(s, def.id, def.placement === "layer" ? place : undefined),
    costText: moneyText(q.total),
    affordable: q.affordable && placeable,
    placement: def.placement,
    buyCount: q.count,
    ...(bulk ? { amountText: t("ui.bulkCount", { n: q.count }) } : {}),
    ...(home ? { home } : {}),
    ...(effect ? { effect } : {}),
    ...(saved ? { saved } : {}),
    ...(wait ? { wait } : {}),
    ...(merges.length > 0 ? { merges } : {}),
  };
}
