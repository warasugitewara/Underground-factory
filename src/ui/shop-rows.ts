// ショップの「機械」タブの1行（純粋。DOM に触らない）。
import { BALANCE, t } from "../content";
import type { Content, MachineDef, Placement } from "../content";
import { bulkQuote, canPlace, mergeQuote, ownedCount, type BuyAmount } from "../core/actions";
import { unlockedLayers } from "../core/dig";
import { tierCountsAt } from "../core/machine-index";
import { formatCount, formatJa } from "../core/numbers";
import { machineGain, mergeGain, type GainReason, type PurchaseGain } from "../core/purchase-gain";
import { ratesFor } from "../core/rates";
import type { MergeTier } from "../core/tier";
import type { GameState } from "../core/types";

/** 「あと◯」を出すのはこの時間まで（これより長いのは、待っても買えないのと同じ）。 */
const WAIT_MAX_SEC = 1000 * 3600;

/** 行の小さな2行目（買うと何が増えるか、増えないならそのわけ）。 */
export interface RowEffect {
  text: string;
  /** up：お金が増える、down：減る、info：深さ・電力、flat：増えない（わけ）。 */
  tone: "up" | "down" | "info" | "flat";
}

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
}

/**
 * 増え方の数。0.01 以上は formatJa、それより小さいものも 0 にせず上から3桁。どちらも切り捨て
 * （ショップは増え方を大きく見せない）。
 */
export function formatGain(n: number): string {
  if (n >= 0.01) return formatJa(n);
  if (!(n > 0)) return "0";
  const digits = Math.min(12, 2 - Math.floor(Math.log10(n)));
  const p = 10 ** digits;
  return (Math.floor(n * p + 1e-9) / p).toFixed(digits);
}

/** 深さの増え方（m/秒）の単位を順に：値が 1 以上になる最初の単位を使う。 */
const DIG_UNITS = [
  ["sec", 1],
  ["min", 60],
  ["hour", 3_600],
  ["cmHour", 360_000],
] as const;

/**
 * 「深さ +2.54cm/時」。m/秒 → m/分 → m/時 のうち 1 以上になる最初のもの、どれも 1 未満なら
 * cm/時、それも 1 未満なら mm/時。上から3桁で切り捨て。
 */
export function digText(metersPerSec: number): string {
  for (const [unit, k] of DIG_UNITS) {
    const v = metersPerSec * k;
    if (v >= 1) return t(`ui.gain.dig.${unit}`, { n: formatJa(v) });
  }
  return t("ui.gain.dig.mmHour", { n: formatGain(metersPerSec * 3_600_000) });
}

function reasonText(r: GainReason, c: Content): string {
  if (r.kind === "bottleneck") {
    const stage = t(`stage.${r.stage}`);
    if (r.layer === undefined) return t("ui.gain.why.bottleneck", { stage });
    const l = c.layers.find((x) => x.id === r.layer);
    return t("ui.gain.why.bottleneckAt", { layer: l ? t(l.nameKey) : r.layer, stage });
  }
  return t(`ui.gain.why.${r.kind}`);
}

/**
 * 買うと何が増えるかの一行。出すものが無ければ undefined。verb が "merge" なら「まとめると +◯/秒」
 * （まとめても生産は減らないので、減るときの文は買うときのまま）。
 */
export function gainEffect(
  g: PurchaseGain,
  c: Content,
  verb: "buy" | "merge" = "buy",
): RowEffect | undefined {
  if (g.money > 0) {
    const rate = formatGain(g.money);
    const key = verb === "merge" ? "ui.gain.merge" : "ui.gain";
    return g.power > 0
      ? { text: t(`${key}.powerMoney`, { n: formatCount(g.power), rate }), tone: "up" }
      : { text: t(`${key}.money`, { rate }), tone: "up" };
  }
  if (g.money < 0) {
    const rate = formatGain(-g.money);
    return {
      text: g.reason
        ? t("ui.gain.lossWhy", { rate, why: reasonText(g.reason, c) })
        : t("ui.gain.loss", { rate }),
      tone: "down",
    };
  }
  if (g.meters > 0) return { text: digText(g.meters), tone: "info" };
  if (g.power > 0) return { text: t("ui.gain.power", { n: formatCount(g.power) }), tone: "info" };
  if (g.click > 0) return { text: t("ui.gain.click", { n: formatGain(g.click) }), tone: "up" };
  if (g.reason) return { text: reasonText(g.reason, c), tone: "flat" };
  return undefined;
}

/**
 * いまのお金 money と収入 perSec で、cost が払えるまでの時間「あと12秒」「あと5分」「あと3時間」。
 * もう払える・収入が無い・長すぎる（WAIT_MAX_SEC より先）なら undefined。
 */
export function waitText(cost: number, money: number, perSec: number): string | undefined {
  if (money >= cost || !(perSec > 0)) return undefined;
  const sec = (cost - money) / perSec;
  if (!(sec <= WAIT_MAX_SEC)) return undefined;
  let time: string;
  if (sec < 60) time = t("ui.wait.sec", { n: Math.max(1, Math.ceil(sec)) });
  else if (sec < 3600) time = t("ui.wait.min", { n: Math.ceil(sec / 60) });
  else time = t("ui.wait.hour", { n: Math.ceil(sec / 3600) });
  return t("ui.wait", { time });
}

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
    const costText = t("ui.moneyValue", { n: formatCount(q.total) });
    const effect = gainEffect(mergeGain(s, c, def, where, tier, q.count), c, "merge");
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
  const effect =
    placeable && def.stage !== "cat"
      ? gainEffect(machineGain(s, c, def, where, q.count), c)
      : undefined;
  const wait =
    placeable && !q.affordable ? waitText(q.total, s.money, ratesFor(s, c).moneyPerSec) : undefined;
  const merges = mergeRows(s, c, def, where, amount);
  return {
    id: def.id,
    name: t(def.nameKey),
    desc: t(def.descKey),
    count: ownedCount(s, def.id, def.placement === "layer" ? place : undefined),
    costText: t("ui.moneyValue", { n: formatCount(q.total) }),
    affordable: q.affordable && placeable,
    placement: def.placement,
    buyCount: q.count,
    ...(bulk ? { amountText: t("ui.bulkCount", { n: q.count }) } : {}),
    ...(def.homeLayer !== undefined ? { home: homeInfo(s, c, def, where) } : {}),
    ...(effect ? { effect } : {}),
    ...(wait ? { wait } : {}),
    ...(merges.length > 0 ? { merges } : {}),
  };
}
