// いまの速さと倍率（Ruling AY）：地図の工程の見出しの下の数字・機械の動く速さ・機械の説明の
// 「倍率の内訳」と「いま ◯/秒」。新しい計算はしない：レート（computeRates / ratesFor）と同じ
// 効果・台数の索引・流れから読み直すだけ（純粋）。
import type { Content, MachineDef } from "../content";
import { collectEffects, effectSources, type SourcedEffect } from "./effects";
import { activeLayerMuls, affectedBySettings, type LayerMuls } from "./layer-settings";
import { machineIndex } from "./machine-index";
import {
  currentLayer,
  outputUnits,
  scanMachines,
  type LayerLine,
  type LineStage,
  type Rates,
} from "./rates";
import { tierOutput, tierUnits, type Tier } from "./tier";
import type { GameState } from "./types";

/** 倍率の内訳の部分（この順に並べる）。 */
export type MulPartKey =
  | "upgrade"
  | "level"
  | "tier"
  | "layer"
  | "cat"
  | "achievement"
  | "blueprint"
  | "season"
  | "city"
  | "house"
  | "fever";
export const MUL_PARTS: readonly MulPartKey[] = [
  "upgrade",
  "level",
  "tier",
  "layer",
  "cat",
  "achievement",
  "blueprint",
  "season",
  "city",
  "house",
  "fever",
];
export interface MulPart {
  key: MulPartKey;
  mul: number;
}
export interface Breakdown {
  /** ×1 の部分は入れない。MUL_PARTS の順。 */
  parts: MulPart[];
  /** すべての部分の積（ティア1の機械1台の基本の出力に対する、いまの倍率）。 */
  total: number;
  /**
   * 処理の速さに掛かる分だけ（機械・工程の効果と層の設定の速さ。ティア・全体の倍率・値段は除く）。
   * 「いま ◯/秒」はこれで数える（rates の scanMachines と同じ）。
   */
  speed: number;
}

/** 流れの工程と鉱石処理：層の品物の値段（生産性モジュール）が効く工程。 */
const VALUE_STAGES = new Set(["mine", "transport", "smelt", "process"]);

/**
 * 種類 d の機械（ティア tier）が置き場 layer で働く倍率の内訳。rates と同じ効果を、出どころごとに
 * 分けて掛ける：機械・工程の効果（発電機は機械の効果だけ）、ティアの上乗せ、層の設定（速さと値段）、
 * 全体の倍率（実績・設計図・猫・フィーバー。生産のお金と掘る速さに掛かる。発電には掛からない）。
 * 猫の機械（餌やり）は倍率が無いので null。
 */
export function breakdownOf(
  d: MachineDef,
  layer: string,
  tier: Tier,
  sources: readonly SourcedEffect[],
  layerMuls: ReadonlyMap<string, LayerMuls>,
): Breakdown | null {
  if (d.stage === "cat") return null;
  const power = d.stage === "power";
  const acc: Record<MulPartKey, number> = {
    upgrade: 1,
    level: 1,
    tier: 1,
    layer: 1,
    cat: 1,
    achievement: 1,
    blueprint: 1,
    season: 1,
    city: 1,
    house: 1,
    fever: 1,
  };
  let speed = 1;
  for (const { source, effect } of sources) {
    const tg = effect.target;
    const own =
      (tg.kind === "machine" && tg.id === d.id) ||
      (!power && tg.kind === "stage" && tg.stage === d.stage);
    if (own) {
      acc[source] *= effect.mul;
      speed *= effect.mul;
    } else if (!power && tg.kind === "global") {
      acc[source] *= effect.mul;
    }
  }
  acc.tier = tierOutput(tier) / tierUnits(tier);
  const lm = affectedBySettings(d) ? layerMuls.get(layer) : undefined;
  if (lm) {
    const out = d.powerUse > 0 ? lm.out : lm.plainOut;
    speed *= out;
    acc.layer = out * (VALUE_STAGES.has(d.stage) ? lm.value : 1);
  }
  let total = 1;
  const parts: MulPart[] = [];
  for (const key of MUL_PARTS) {
    total *= acc[key];
    if (Math.abs(acc[key] - 1) > 1e-9) parts.push({ key, mul: acc[key] });
  }
  return { parts, total, speed };
}

/** 機械の説明用：種類 type・ティア tier の機械が layer で働く倍率の内訳。 */
export function machineBreakdown(
  s: GameState,
  c: Content,
  type: string,
  layer: string,
  tier: Tier = 1,
): Breakdown | null {
  const d = c.machines.find((m) => m.id === type);
  if (!d) return null;
  return breakdownOf(d, layer, tier, effectSources(s, c), activeLayerMuls(s, c));
}

// ---- 動く速さ ----
/** 機械のアニメの時計の速さの下限（止まっている機械もゆっくり動く）と上限。 */
export const ANIM_IDLE = 0.15;
export const ANIM_MAX = 2;
/**
 * 処理の速さの倍率 speed を、動く速さの倍率に縮める（Ruling BA2）：1 + 0.25·log2(speed)。
 * ×1 で 1、×8 で 1.75、×1 未満は 1（遅い機械をさらに遅く見せない）。後半の大きな倍率でも上限に張り付かない。
 */
export function speedFactor(speed: number): number {
  return 1 + 0.25 * Math.log2(Math.max(1, Number.isFinite(speed) ? speed : 1));
}

/**
 * 機械のアニメの時計の速さ（Ruling BA / BA2）：工程の稼働率 × 電力の効率（電動の機械だけ）×
 * speedFactor(処理の速さの倍率 speed：機械・工程の効果・レベル・ティア・層の設定の速さ。お金だけに効く
 * 倍率は入れない) × フィーバーの弾み fever を、[ANIM_IDLE, ANIM_MAX] に収める。
 * ふつうの機械が全力で 1。稼働率 0 は ANIM_IDLE（画面が止まって見えないように）。
 */
export function animRate(
  util: number,
  efficiency: number,
  powered: boolean,
  speed = 1,
  fever = 1,
): number {
  const r =
    Math.max(0, util) *
    (powered ? Math.max(0, efficiency) : 1) *
    speedFactor(speed) *
    Math.max(0, fever);
  if (!(r > ANIM_IDLE)) return ANIM_IDLE;
  return Math.min(ANIM_MAX, r);
}

// ---- 地図の工程の数字 ----
export interface StageLive {
  /** 実際に処理している量（個/秒。stageFlows と同じ）。 */
  rate: number;
  /** 処理能力（個/秒。電力の効率込み）。 */
  capacity: number;
  /** rate / capacity（0..1。能力 0 なら 0）。 */
  util: number;
  /** その層のその工程の機械の、いまの倍率（基本の出力で重みをつけた平均。全体の倍率込み）。 */
  mul: number;
  /** その層のボトルネックの工程か（LayerLine.bottleneck、精錬は smeltShort）。 */
  bottleneck: boolean;
}
export interface LayerLive {
  layer: string;
  /** 流れの工程の機械がある層だけ。精錬は精錬の機械があるときだけ。 */
  stages: Partial<Record<LineStage, StageLive>>;
  /** LayerLine.moneyPerSec（お金/秒）。 */
  money: number;
  /** 全体の稼ぎに占める割合（0..1）。稼いでいる層が 1 つ以下なら null。 */
  share: number | null;
  /** この層の流れが出荷で止まっている（LayerLine.bottleneck が ship：出荷所が無い・足りない）。 */
  shipBottleneck: boolean;
}
export interface PowerLive {
  gen: number;
  use: number;
  efficiency: number;
  /** use / gen（0..1）。 */
  util: number;
}
export interface LiveView {
  rates: Rates;
  /** 着いた層のうち、機械のある層（内容の順）。 */
  layers: Map<string, LayerLive>;
  power: PowerLive;
  /** `${置き場}\u0000${種類}` → 機械のアニメの時計の速さ（animRate）。 */
  anim: Map<string, number>;
  /** `${置き場}\u0000${種類}` → その機械の工程の稼働率（0..1）。 */
  util: Map<string, number>;
}

export const animKey = (layer: string, type: string) => `${layer}\u0000${type}`;

const LINE: readonly LineStage[] = ["mine", "transport", "smelt"];

/** 置き場の工程の実際の流れと能力（いまの rates と、同じ効果の能力から）。 */
function lineFlow(line: LayerLine, stage: LineStage): number {
  return stage === "smelt" ? line.ingot : line.ore + line.ingot;
}

const util = (flow: number, cap: number) => (cap > 0 ? Math.min(1, Math.max(0, flow / cap)) : 0);

/**
 * いまの数字（rates と同じ状態から）。地図の数字と機械の動く速さに使う。
 * rates は ratesFor(s, c) の結果（同じ状態のもの）。
 */
export function computeLive(s: GameState, c: Content, rates: Rates): LiveView {
  const sources = effectSources(s, c);
  const layerMuls = activeLayerMuls(s, c);
  const scan = scanMachines(s, c, collectEffects(s, c));
  const idx = machineIndex(s);
  const defs = new Map(c.machines.map((m) => [m.id, m]));
  const lines = new Map(rates.lines.map((l) => [l.layer, l]));
  const eff = rates.powerEfficiency;

  // 種類×置き場の倍率（ティアの上乗せは置き場の平均）と、工程の重み付きの平均
  const anim = new Map<string, number>();
  const utils = new Map<string, number>();
  const stageMul = new Map<string, { base: number; weighted: number }>();
  /**
   * 種類×置き場の、表示する倍率 total と、動く速さに掛ける倍率 speed（Ruling BA：処理の速さに効く分
   * ＝機械・工程の効果・レベル・ティア・層の設定の速さと、目に見える弾みとしてフィーバーだけ。
   * お金だけに効く倍率（実績・設計図・猫・値段）は入れない）。ティアの上乗せは置き場の平均。
   */
  const typeMul = (d: MachineDef, layer: string, units: number) => {
    const b = breakdownOf(d, layer, 1, sources, layerMuls);
    if (!b) return { total: 1, speed: 1, fever: 1 };
    const tier = units > 0 ? outputUnits(units, idx.tiered.get(d.id)?.get(layer)) / units : 1;
    const fever = b.parts.find((p) => p.key === "fever")?.mul ?? 1;
    return { total: b.total * tier, speed: b.speed * tier, fever };
  };

  const power: PowerLive = {
    gen: rates.powerGen,
    use: rates.powerUse,
    efficiency: eff,
    util:
      rates.powerGen > 0
        ? Math.min(1, rates.powerUse / rates.powerGen)
        : rates.powerUse > 0
          ? 1
          : 0,
  };
  let shipped = 0;
  for (const l of rates.lines) shipped += l.ore + l.ingot;
  const shipUtil = util(shipped, scan.caps.get("surface")?.get("ship") ?? 0);
  const materialUtil = new Map(rates.materials.map((m) => [m.producer, util(m.used, m.supply)]));

  const layerHas = new Set<string>();
  const lineHas = new Set<string>();
  for (const [type, byLayer] of idx.byType) {
    const d = defs.get(type);
    if (!d) continue;
    for (const [layer, units] of byLayer) {
      if (!(units > 0)) continue;
      layerHas.add(layer);
      const line = lines.get(layer);
      const m = typeMul(d, layer, units);
      let u = 1;
      if (d.stage === "mine" || d.stage === "transport" || d.stage === "smelt") {
        lineHas.add(layer);
        const key = `${layer}:${d.stage}`;
        const w = stageMul.get(key) ?? { base: 0, weighted: 0 };
        w.base += units * d.output;
        w.weighted += units * d.output * m.total;
        stageMul.set(key, w);
        u = line ? util(lineFlow(line, d.stage), scan.caps.get(layer)?.get(d.stage) ?? 0) : 0;
      } else if (d.stage === "process") {
        lineHas.add(layer);
        const st = line?.process?.stages.find((x) => x.machine === d.id);
        u = st ? util(st.flow, st.capacity) : 0;
      } else if (d.stage === "material") u = materialUtil.get(d.id) ?? 0;
      else if (d.stage === "power") u = power.util;
      else if (d.stage === "ship") u = shipUtil;
      anim.set(animKey(layer, type), animRate(u, eff, d.powerUse > 0, m.speed, m.fever));
      utils.set(animKey(layer, type), u);
    }
  }

  let total = 0;
  let earning = 0;
  for (const l of rates.lines) {
    if (l.moneyPerSec > 0) {
      total += l.moneyPerSec;
      earning++;
    }
  }
  const layers = new Map<string, LayerLive>();
  for (const l of rates.lines) {
    if (!layerHas.has(l.layer)) continue;
    const stages: LayerLive["stages"] = {};
    if (lineHas.has(l.layer)) {
      for (const st of LINE) {
        const w = stageMul.get(`${l.layer}:${st}`);
        // 精錬の機械が無い層は鉱石のまま売る仕様なので、精錬の数字は出さない
        if (st === "smelt" && !w) continue;
        const capacity = scan.caps.get(l.layer)?.get(st) ?? 0;
        const rate = lineFlow(l, st);
        stages[st] = {
          rate,
          capacity,
          util: util(rate, capacity),
          mul: w && w.base > 0 ? w.weighted / w.base : globalMulOf(sources),
          bottleneck:
            st === "smelt"
              ? l.smeltShort && l.ingot > 0
              : l.bottleneck === st || l.alsoLimits === st,
        };
      }
    }
    layers.set(l.layer, {
      layer: l.layer,
      stages,
      money: l.moneyPerSec,
      share: earning > 1 && total > 0 ? l.moneyPerSec / total : null,
      shipBottleneck: l.bottleneck === "ship",
    });
  }
  return { rates, layers, power, anim, util: utils };
}

/** 機械の無い工程の倍率：全体の倍率だけ（機械を置けばそれが掛かる）。 */
function globalMulOf(sources: readonly SourcedEffect[]): number {
  let m = 1;
  for (const { effect } of sources) if (effect.target.kind === "global") m *= effect.mul;
  return m;
}

const memo = new WeakMap<Rates, { s: GameState; c: Content; live: LiveView }>();

/**
 * computeLive と同じ値。rates が同じオブジェクト（ratesFor は読むものが変わるまで同じものを返す）
 * なら、前回の結果（同じオブジェクト）を返す。地図はこれで、数字が変わったときだけ文字を作り直す。
 */
export function liveFor(s: GameState, c: Content, rates: Rates): LiveView {
  const m = memo.get(rates);
  if (m && m.s === s && m.c === c) return m.live;
  const live = computeLive(s, c, rates);
  memo.set(rates, { s, c, live });
  return live;
}

/** 置き場 layer の種類 type の、ティアの上乗せ込みの台数分（rates の生産の数え方）。 */
function outUnits(s: GameState, type: string, layer: string): number {
  const idx = machineIndex(s);
  return outputUnits(idx.byType.get(type)?.get(layer) ?? 0, idx.tiered.get(type)?.get(layer));
}

/**
 * 置き場 layer の種類 type の機械が、いま全部で出している量：台数分（ティアの上乗せ込み）×
 * 1台の速さ（電力の効率込み）× 工程の稼働率。流れの工程・処理・出荷は個/秒、材料は材料/秒、
 * 発電機は使われている電力、掘削機は m/秒。機械が無い・猫の機械なら null。
 */
export function machineNow(
  s: GameState,
  c: Content,
  type: string,
  layer: string,
  rates: Rates,
): number | null {
  const d = c.machines.find((m) => m.id === type);
  if (!d) return null;
  const n = outUnits(s, type, layer);
  if (!(n > 0)) return null;
  const b = breakdownOf(d, layer, 1, effectSources(s, c), activeLayerMuls(s, c));
  if (!b) return null;
  const live = liveFor(s, c, rates);
  const powered = d.powerUse > 0 && d.stage !== "power";
  const each = d.output * b.speed * (powered ? rates.powerEfficiency : 1);
  const u = live.util.get(animKey(layer, type)) ?? 0;
  if (d.stage === "dig") {
    // 掘る速さは全体の倍率込みで、いまの層の硬さで割る（rates の digMetersPerSec と同じ）
    const gm = globalMulOf(effectSources(s, c));
    return (n * each * gm) / currentLayer(s.depth, c).hardness;
  }
  return n * each * u;
}
