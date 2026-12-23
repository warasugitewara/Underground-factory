// いまの速さと倍率（Ruling AY）：地図の工程の見出しの下の数字・機械の動く速さ・機械の説明の
// 「倍率の内訳」と「いま ◯/秒」。新しい計算はしない：レート（computeRates / ratesFor）と同じ
// 効果・台数の索引・流れから読み直すだけ（純粋）。
import { byId } from "../content";
import type { Content, MachineDef } from "../content";
import { currentLayer } from "./dig";
import { effectSources, mult, type SourcedEffect } from "./effects";
import { activeLayerMuls, affectedBySettings, outMulOf, type LayerMuls } from "./layer-settings";
import { machineIndex } from "./machine-index";
import {
  capOf,
  isLineStage,
  LINE_STAGES,
  outputUnits,
  scanMachines,
  shippedPerSec,
  type LayerLine,
  type LineStage,
  type Rates,
  type Scan,
} from "./rates";
import { tierOutput, tierUnits, type Tier } from "./tier";
import type { GameState } from "./types";

/** 倍率の内訳の部分（この順に並べる）。 */
const MUL_PARTS = [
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
] as const;
export type MulPartKey = (typeof MUL_PARTS)[number];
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
function breakdownOf(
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
    const out = outMulOf(d, lm);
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
  const d = byId(c.machines, type);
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
function speedFactor(speed: number): number {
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

/** 層のラインの工程 stage を実際に通っている量（精錬はインゴットにした量）。 */
function lineFlow(line: LayerLine, stage: LineStage): number {
  return stage === "smelt" ? line.ingot : line.ore + line.ingot;
}

const util = (flow: number, cap: number) => (cap > 0 ? Math.min(1, Math.max(0, flow / cap)) : 0);

/** 発電が 0 なら、電力を使う機械があれば 1（足りない）、無ければ 0。 */
function powerLive(rates: Rates): PowerLive {
  const { powerGen: gen, powerUse: use, powerEfficiency: efficiency } = rates;
  return { gen, use, efficiency, util: gen > 0 ? Math.min(1, use / gen) : use > 0 ? 1 : 0 };
}

/**
 * 種類 d の機械（置き場 layer）の工程の稼働率（0..1）を引く関数を作る。流れは rates、能力は同じ状態の
 * caps から。掘削機と猫の機械は詰まることがないので 1。
 */
function utilReader(
  rates: Rates,
  caps: Scan["caps"],
  power: PowerLive,
): (d: MachineDef, layer: string) => number {
  const lines = new Map(rates.lines.map((l) => [l.layer, l]));
  const shipUtil = util(shippedPerSec(rates), capOf(caps, "surface", "ship"));
  const materialUtil = new Map(rates.materials.map((m) => [m.producer, util(m.used, m.supply)]));
  return (d, layer) => {
    const line = lines.get(layer);
    if (isLineStage(d.stage)) {
      return line ? util(lineFlow(line, d.stage), capOf(caps, layer, d.stage)) : 0;
    }
    switch (d.stage) {
      case "process": {
        const st = line?.process?.stages.find((x) => x.machine === d.id);
        return st ? util(st.flow, st.capacity) : 0;
      }
      case "material":
        return materialUtil.get(d.id) ?? 0;
      case "power":
        return power.util;
      case "ship":
        return shipUtil;
      default:
        return 1;
    }
  };
}

/** 機械のある置き場1つの集計。 */
interface LayerTally {
  /** ラインの機械（流れの工程か鉱石処理）がある。 */
  line: boolean;
  /** 工程の倍率の平均を出すための、基本の出力の合計 base と、それに倍率を掛けた合計 weighted。 */
  stages: Partial<Record<LineStage, { base: number; weighted: number }>>;
}

/** 着いた層のうち機械のある層の、稼ぎと工程の数字（内容の順）。global は全体の倍率。 */
function layersLive(
  rates: Rates,
  caps: Scan["caps"],
  tallies: ReadonlyMap<string, LayerTally>,
  global: number,
): Map<string, LayerLive> {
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
    const tally = tallies.get(l.layer);
    if (!tally) continue;
    const stages: LayerLive["stages"] = {};
    if (tally.line) {
      for (const st of LINE_STAGES) {
        const w = tally.stages[st];
        // 精錬の機械が無い層は鉱石のまま売る仕様なので、精錬の数字は出さない
        if (st === "smelt" && !w) continue;
        const capacity = capOf(caps, l.layer, st);
        const rate = lineFlow(l, st);
        stages[st] = {
          rate,
          capacity,
          util: util(rate, capacity),
          // 機械の無い工程は全体の倍率だけ（機械を置けばそれが掛かる）
          mul: w && w.base > 0 ? w.weighted / w.base : global,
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
  return layers;
}

/**
 * いまの数字（rates と同じ状態から）。地図の数字と機械の動く速さに使う。
 * rates は ratesFor(s, c) の結果（同じ状態のもの）。
 */
export function computeLive(s: GameState, c: Content, rates: Rates): LiveView {
  const sources = effectSources(s, c);
  const effects = sources.map((x) => x.effect);
  const { caps, layerMuls } = scanMachines(s, c, effects);
  const idx = machineIndex(s);
  const power = powerLive(rates);
  const utilOf = utilReader(rates, caps, power);
  /**
   * 種類×置き場の、表示する倍率 total と、動く速さに掛ける倍率 speed（Ruling BA：処理の速さに効く分
   * ＝機械・工程の効果・レベル・ティア・層の設定の速さと、目に見える弾みとしてフィーバーだけ。
   * お金だけに効く倍率（実績・設計図・猫・値段）は入れない）。ティアの上乗せは置き場の平均。
   */
  const typeMul = (d: MachineDef, layer: string, units: number) => {
    const b = breakdownOf(d, layer, 1, sources, layerMuls);
    if (!b) return { total: 1, speed: 1, fever: 1 };
    const tier = outputUnits(units, idx.tiered.get(d.id)?.get(layer)) / units;
    const fever = b.parts.find((p) => p.key === "fever")?.mul ?? 1;
    return { total: b.total * tier, speed: b.speed * tier, fever };
  };

  const anim = new Map<string, number>();
  const utils = new Map<string, number>();
  const tallies = new Map<string, LayerTally>();
  for (const [type, byLayer] of idx.byType) {
    const d = byId(c.machines, type);
    if (!d) continue;
    for (const [layer, units] of byLayer) {
      if (!(units > 0)) continue;
      const m = typeMul(d, layer, units);
      const u = utilOf(d, layer);
      const key = animKey(layer, type);
      anim.set(key, animRate(u, rates.powerEfficiency, d.powerUse > 0, m.speed, m.fever));
      utils.set(key, u);

      let tally = tallies.get(layer);
      if (!tally) tallies.set(layer, (tally = { line: false, stages: {} }));
      if (VALUE_STAGES.has(d.stage)) tally.line = true;
      if (isLineStage(d.stage)) {
        const w = (tally.stages[d.stage] ??= { base: 0, weighted: 0 });
        w.base += units * d.output;
        w.weighted += units * d.output * m.total;
      }
    }
  }
  const layers = layersLive(rates, caps, tallies, mult(effects, { kind: "global" }));
  return { rates, layers, power, anim, util: utils };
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
  const d = byId(c.machines, type);
  if (!d) return null;
  const idx = machineIndex(s);
  // 台数分に、まとめた機械の上乗せを足す（rates の生産の数え方）
  const units = idx.byType.get(type)?.get(layer) ?? 0;
  const n = outputUnits(units, idx.tiered.get(type)?.get(layer));
  if (!(n > 0)) return null;
  const sources = effectSources(s, c);
  const b = breakdownOf(d, layer, 1, sources, activeLayerMuls(s, c));
  if (!b) return null;
  const powered = d.powerUse > 0 && d.stage !== "power";
  const each = d.output * b.speed * (powered ? rates.powerEfficiency : 1);
  if (d.stage === "dig") {
    // 掘る速さは全体の倍率込みで、いまの層の硬さで割る（rates の digMetersPerSec と同じ）
    const effects = sources.map((x) => x.effect);
    const gm = mult(effects, { kind: "global" });
    return (n * each * gm) / currentLayer(s.depth, c).hardness;
  }
  return n * each * (liveFor(s, c, rates).util.get(animKey(layer, type)) ?? 0);
}
