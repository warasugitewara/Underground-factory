// ショップの「機械」タブの1行（純粋。DOM に触らない）。
import { t } from "../content";
import type { Content, MachineDef, Placement } from "../content";
import { bulkQuote, canPlace, ownedCount, type BuyAmount } from "../core/actions";
import { unlockedLayers } from "../core/dig";
import { formatJa } from "../core/numbers";
import type { GameState } from "../core/types";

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
}

/** 数える数（100未満は小数を出さない）。hud.svelte の formatCount と同じ。 */
const whole = (n: number) => (n < 100 ? String(Math.max(0, Math.floor(n))) : formatJa(n));

function homeInfo(s: GameState, c: Content, def: MachineDef, place: string): HomeInfo | undefined {
  const home = def.homeLayer;
  if (home === undefined) return undefined;
  const layerDef = c.layers.find((l) => l.id === home);
  const layer = layerDef ? t(layerDef.nameKey) : home;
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
  return {
    id: def.id,
    name: t(def.nameKey),
    desc: t(def.descKey),
    count: ownedCount(s, def.id, def.placement === "layer" ? place : undefined),
    costText: t("ui.moneyValue", { n: whole(q.total) }),
    affordable: q.affordable && canPlace(def, where),
    placement: def.placement,
    buyCount: q.count,
    ...(bulk ? { amountText: t("ui.bulkCount", { n: q.count }) } : {}),
    ...(def.homeLayer !== undefined ? { home: homeInfo(s, c, def, where) } : {}),
  };
}
