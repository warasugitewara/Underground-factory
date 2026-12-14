// ショップの「機械」タブの1行（純粋。DOM に触らない）。
import { BALANCE, t } from "../content";
import type { Content, MachineDef, Placement } from "../content";
import { ORE_LAB_ID } from "../content/process";
import { bulkQuote, canPlace, mergeQuote, ownedCount, type BuyAmount } from "../core/actions";
import { unlockedLayers } from "../core/dig";
import {
  canConfigure,
  MAX_SLOTS,
  MODULE_KINDS,
  nextSlotCost,
  settingOf,
  withModule,
} from "../core/layer-settings";
import { tierCountsAt } from "../core/machine-index";
import { formatCount, formatJa } from "../core/numbers";
import {
  machineGain,
  mergeGain,
  settingGain,
  type GainReason,
  type PurchaseGain,
} from "../core/purchase-gain";
import type { LineProcess } from "../core/process";
import { ratesFor } from "../core/rates";
import type { MergeTier } from "../core/tier";
import type { GameState, ModuleKind } from "../core/types";
import { rateUnit, type RateUnit } from "./rate-unit";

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

/**
 * 増え方の数。0.01 以上は formatJa、それより小さいものも 0 にせず上から3桁。どちらも切り捨て
 * （ショップは増え方を大きく見せない）。
 */
export function formatGain(n: number): string {
  if (n >= 0.01) return formatJa(n);
  return formatSmall(n);
}

/** 1 未満の数を上から3桁で切り捨て（0.300、0.0883、0.000630）。0 以下は "0"。 */
function formatSmall(n: number): string {
  if (!(n > 0)) return "0";
  const digits = Math.min(12, 2 - Math.floor(Math.log10(n)));
  const p = 10 ** digits;
  return (Math.floor(n * p + 1e-9) / p).toFixed(digits);
}

/** 1秒・1時間あたりにする倍率。 */
const PER: Record<RateUnit, number> = { sec: 1, hour: 3_600 };

/**
 * 深さの速さ「0.00705mm/秒」「2.54cm/時」。時間の単位は unit（既定はいまの設定：rate-unit.ts）に
 * そろえ、長さは m → cm のうち 1 以上になる最初のもの、どちらも 1 未満なら mm。
 * 1 以上は formatJa、1 未満は上から3桁（末尾の 0 も残す：5.60、0.210、0.000123）。どちらも切り捨て。
 * 深さの速さを文字にするのはこの関数だけ（ショップの行・機械の説明・digText）。
 */
export function digRate(metersPerSec: number, unit: RateUnit = rateUnit()): string {
  const m = metersPerSec * PER[unit];
  if (m >= 1) return t(`ui.rate.m.${unit}`, { n: formatJa(m) });
  if (m * 100 >= 1) return t(`ui.rate.cm.${unit}`, { n: formatJa(m * 100) });
  const mm = m * 1000;
  return t(`ui.rate.mm.${unit}`, { n: mm >= 1 ? formatJa(mm) : formatSmall(mm) });
}

/** 「深さ +2.54cm/秒」（digRate の前に「深さ +」）。 */
export function digText(metersPerSec: number, unit: RateUnit = rateUnit()): string {
  return t("ui.gain.dig", { rate: digRate(metersPerSec, unit) });
}

/**
 * 掘る速さが gainMeters（m/秒）増えると、次の層までの時間がどう縮むか「金鉱層まで あと30分→20分」。
 * いまの速さ metersPerSec が 0 なら「あと20分」だけ。最後の層より下・増えない・前後が同じ文字なら undefined。
 * 時間なので、速さの単位（/秒・/時）では変わらない。
 */
export function digSaveEffect(
  depth: number,
  c: Content,
  metersPerSec: number,
  gainMeters: number,
): RowEffect | undefined {
  const next = c.layers.find((l) => l.startDepth > depth);
  if (!next || !(gainMeters > 0)) return undefined;
  const name = t(next.nameKey);
  const left = next.startDepth - depth;
  const after = waitTime(left / ((metersPerSec > 0 ? metersPerSec : 0) + gainMeters));
  if (!(metersPerSec > 0))
    return { text: t("ui.gain.dig.saveFirst", { name, after }), tone: "info" };
  const before = waitTime(left / metersPerSec);
  if (before === after) return undefined;
  return { text: t("ui.gain.dig.save", { name, before, after }), tone: "info" };
}

function reasonText(r: GainReason, c: Content): string {
  if (r.kind === "bottleneck" || r.kind === "together") {
    const stage = t(`stage.${r.stage}`);
    if (r.layer === undefined) return t(`ui.gain.why.${r.kind}`, { stage });
    const l = c.layers.find((x) => x.id === r.layer);
    return t(`ui.gain.why.${r.kind}At`, { layer: l ? t(l.nameKey) : r.layer, stage });
  }
  if (r.kind === "processBefore") {
    const def = c.machines.find((m) => m.id === r.machine);
    return t("ui.gain.why.processBefore", { name: def ? t(def.nameKey) : r.machine });
  }
  if (r.kind === "material" || r.kind === "materialSpare") {
    return t(`ui.gain.why.${r.kind}`, { material: t(`material.${r.material}`) });
  }
  return t(`ui.gain.why.${r.kind}`);
}

/**
 * 買うと何が増えるかの一行。出すものが無ければ undefined。verb が "merge" なら「まとめると +◯/秒」
 * （まとめても生産は減らないので、減るときの文は買うときのまま）。"set" なら層の設定を変えたとき
 * （オーバークロック・モジュール）で、動詞を付けずに「+◯/秒」「−◯/秒」。
 */
export function gainEffect(
  g: PurchaseGain,
  c: Content,
  verb: "buy" | "merge" | "set" = "buy",
): RowEffect | undefined {
  if (g.money > 0) {
    const rate = formatGain(g.money);
    const key = verb === "merge" ? "ui.gain.merge" : verb === "set" ? "ui.gain.set" : "ui.gain";
    return g.power > 0
      ? { text: t(`${key}.powerMoney`, { n: formatCount(g.power), rate }), tone: "up" }
      : { text: t(`${key}.money`, { rate }), tone: "up" };
  }
  if (g.money < 0) {
    const rate = formatGain(-g.money);
    const key = verb === "set" ? "ui.gain.set" : "ui.gain";
    return {
      text: g.reason
        ? t(`${key}.lossWhy`, { rate, why: reasonText(g.reason, c) })
        : t(`${key}.loss`, { rate }),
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
  return t("ui.wait", { time: waitTime(sec) });
}

/** 待ち時間（秒）を「12秒」「5分」「3時間」に（どれも切り上げ。1秒未満は 1秒）。 */
export function waitTime(sec: number): string {
  if (sec < 60) return t("ui.wait.sec", { n: Math.max(1, Math.ceil(sec)) });
  if (sec < 3600) return t("ui.wait.min", { n: Math.ceil(sec / 60) });
  return t("ui.wait.hour", { n: Math.ceil(sec / 3600) });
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
    const costText = t("ui.moneyValue", { n: formatCount(q.total) });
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
    ...(saved ? { saved } : {}),
    ...(wait ? { wait } : {}),
    ...(merges.length > 0 ? { merges } : {}),
  };
}

/** モジュールの枠の1つの選択肢（null は「空き」：外す）。 */
export interface ModuleChoice {
  kind: ModuleKind | null;
  /** 「速度」「空き」 */
  name: string;
  /** 「電動の機械が速さ×1.25・電力×1.6」（空きには無い）。 */
  desc?: string;
  /** いまはまっている（空きなら、枠が空いている）。 */
  selected: boolean;
  /** これに変えると何が増えるか（いまのものには無い）。 */
  effect?: RowEffect;
}
export interface SlotView {
  index: number;
  /** 「枠1」 */
  label: string;
  /** いまはまっているモジュール（空きなら null）。 */
  module: ModuleKind | null;
  choices: ModuleChoice[];
}
/** 「機械」タブの置く層の設定（オーバークロック・モジュールの枠）。 */
export interface LayerSettingsView {
  layer: string;
  /** 「岩盤の設定」（まとまりの読み上げ）。 */
  label: string;
  /** 閉じているときの一行「オーバークロック 切・モジュール 1/2」。 */
  summary: string;
  overclock: {
    on: boolean;
    /** 入れる（切る）と何が増えるか（減るか）。 */
    effect?: RowEffect;
  };
  slots: SlotView[];
  /**
   * モジュールの説明の一覧（速度・生産性・効率。いつも見せる：触って選ぶ人もキーボードの人も、
   * 選ぶ前に読めるように）。
   */
  modules: { kind: ModuleKind; name: string; desc: string }[];
  /** 枠を増やすボタン（もう2つなら無い）。 */
  buySlot?: {
    costText: string;
    affordable: boolean;
    ariaLabel: string;
    /** 払えないとき「あと12秒」。 */
    wait?: string;
  };
}

/**
 * 置く層 layer の設定のまとまり。深さが足りない（50m より上）・層ではない（地上など）なら null。
 * オーバークロックのスイッチとモジュールの選択肢には、変えると何が増えるか（減るか）を付ける。
 */
export function layerSettingsView(
  s: GameState,
  c: Content,
  layer: string,
): LayerSettingsView | null {
  if (!canConfigure(s, c, layer)) return null;
  const def = c.layers.find((l) => l.id === layer)!;
  const name = t(def.nameKey);
  const cur = settingOf(s, layer);
  const set = (next: Parameters<typeof settingGain>[3]) =>
    gainEffect(settingGain(s, c, layer, next), c, "set");
  const ocEffect = set({ ...cur, overclock: !cur.overclock });
  const slots: SlotView[] = [];
  for (let i = 0; i < Math.min(cur.slots, MAX_SLOTS); i++) {
    const module = cur.modules[i] ?? null;
    const choices: ModuleChoice[] = [null, ...MODULE_KINDS].map((kind) => {
      const next = withModule(cur, i, kind);
      const effect = next ? set(next) : undefined;
      return {
        kind,
        name: kind === null ? t("ui.layer.slotEmpty") : t(`module.${kind}.name`),
        ...(kind !== null ? { desc: t(`module.${kind}.desc`) } : {}),
        selected: module === kind,
        ...(effect && module !== kind ? { effect } : {}),
      };
    });
    slots.push({ index: i, label: t("ui.layer.slot", { n: i + 1 }), module, choices });
  }
  const cost = nextSlotCost(s, c, layer);
  let buySlot: LayerSettingsView["buySlot"];
  if (cost !== null) {
    const costText = t("ui.moneyValue", { n: formatCount(cost) });
    const affordable = s.money >= cost;
    const wait = affordable ? undefined : waitText(cost, s.money, ratesFor(s, c).moneyPerSec);
    buySlot = {
      costText,
      affordable,
      ariaLabel: t("ui.layer.slotBuyAria", { layer: name, cost: costText }),
      ...(wait ? { wait } : {}),
    };
  }
  const used = cur.modules.slice(0, cur.slots).filter(Boolean).length;
  const summary = [
    t(cur.overclock ? "ui.layer.summary.ocOn" : "ui.layer.summary.ocOff"),
    cur.slots > 0
      ? t("ui.layer.summary.mods", { used, slots: Math.min(cur.slots, MAX_SLOTS) })
      : t("ui.layer.summary.noSlot"),
  ].join(t("ui.layer.summary.join"));
  return {
    layer,
    label: t("ui.layer.aria", { layer: name }),
    summary,
    overclock: { on: cur.overclock, ...(ocEffect ? { effect: ocEffect } : {}) },
    slots,
    modules: MODULE_KINDS.map((kind) => ({
      kind,
      name: t(`module.${kind}.name`),
      desc: t(`module.${kind}.desc`),
    })),
    ...(buySlot ? { buySlot } : {}),
  };
}

/** 「機械」タブの置く層の、鉱石処理の一行（鉱石処理の研究を持っているときだけ）。 */
export interface ProcessLineView {
  layer: string;
  /** 「処理：値段 ×2.0」 */
  text: string;
  /** 材料が足りない段ごとに「洗浄機：水が足りず 50%」。 */
  short: string[];
}

/** 倍率を小数1桁に（切り捨て。×5.0 は全部処理したときだけ）。 */
const mulOneDecimal = (m: number) => (Math.floor(m * 10 + 1e-9) / 10).toFixed(1);

/** 鉱石処理の段で、材料が足りずに止まっている分の文（「洗浄機：水が足りず 50%」）。 */
export function processShortTexts(c: Content, proc: LineProcess | undefined): string[] {
  const out: string[] = [];
  for (const st of proc?.stages ?? []) {
    if (!st.material || !(st.demand > 0) || st.supplied >= 1) continue;
    const def = c.machines.find((m) => m.id === st.machine);
    out.push(
      t("ui.process.short", {
        stage: def ? t(def.nameKey) : st.machine,
        material: t(`material.${st.material}`),
        pct: Math.floor(st.supplied * 100),
      }),
    );
  }
  return out;
}

/**
 * 置く層 layer の鉱石処理の一行。鉱石処理の研究が無ければ null（はじめて遊ぶ人には見せない）。
 * 処理の機械が無い層は「×1.0」。
 */
export function processLineView(s: GameState, c: Content, layer: string): ProcessLineView | null {
  if (!s.blueprints.upgrades.includes(ORE_LAB_ID)) return null;
  if (!c.layers.some((l) => l.id === layer)) return null;
  const proc = ratesFor(s, c).lines.find((l) => l.layer === layer)?.process;
  return {
    layer,
    text: t("ui.process.line", { mul: mulOneDecimal(proc?.mul ?? 1) }),
    short: processShortTexts(c, proc),
  };
}
