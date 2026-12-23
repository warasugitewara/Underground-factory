import { BALANCE, byId } from "../content";
import type { Content, Effect, LayerDef, Stage } from "../content";
import { currentLayer, unlockedLayers } from "./dig";
import { collectEffects, isCatHappy, mult } from "./effects";
import {
  computeFlows,
  type GraphNode,
  type NodeFlow,
  type NodeStage,
  type ProductionGraph,
} from "./graph";
import {
  activeLayerMuls,
  affectedBySettings,
  layerSettingsKey,
  outMulOf,
  type LayerMuls,
} from "./layer-settings";
import { machineIndex, type MachineIndex, type TierCounts } from "./machine-index";
import { computeProcess, type LineProcess, type MaterialFlow, type ProcessResult } from "./process";
import { tierOutput, tierPower, tierUnits, type MergeTier } from "./tier";
import type { GameState } from "./types";

// 層は dig.ts が決める。レートと一緒に currentLayer を読むところのために、ここからも出す
export { currentLayer };

export interface LayerLine {
  layer: string;
  ore: number;
  ingot: number;
  moneyPerSec: number;
  bottleneck: NodeStage | null;
  /**
   * bottleneck と同じだけ詰まっているもう1つの工程（採掘と運搬の能力がちょうど同じとき、bottleneck は
   * 採掘で、これが運搬）。片方だけ増やしても流れは増えない。ちょうど同じでなければ無し。
   */
  alsoLimits?: NodeStage;
  smeltShort: boolean;
  /** 鉱石処理（I1）：処理の機械がある層だけ。moneyPerSec にはもう倍率が掛かっている。 */
  process?: LineProcess;
}
export interface Rates {
  moneyPerSec: number;
  /** 掘削量/秒（硬さで割る前）。advanceDepth に渡す値。 */
  digPower: number;
  digMetersPerSec: number;
  clickPower: number;
  clickMoney: number;
  powerGen: number;
  powerUse: number;
  powerEfficiency: number;
  lines: LayerLine[];
  /** 鉱石処理の材料（水・薬品・触媒）の、全層の合計（作る量と使う量）。 */
  materials: MaterialFlow[];
}

/** 全層で出荷まで届く品物（鉱石とインゴットの合計、個/秒）。 */
export function shippedPerSec(rates: Rates): number {
  let n = 0;
  for (const l of rates.lines) n += l.ore + l.ingot;
  return n;
}

/** 1 つの工程の処理能力（個/秒）と、実際に流れている量（個/秒）。 */
export interface StageFlow {
  capacity: number;
  flow: number;
}
export type LineStage = "mine" | "transport" | "smelt";
/** 層ごとの工程の流れと、全層で共有する出荷。 */
export interface StageFlows {
  layers: Map<string, Record<LineStage, StageFlow>>;
  ship: StageFlow;
}

/** 層のラインの工程（流れる順）。 */
export const LINE_STAGES = ["mine", "transport", "smelt"] as const satisfies LineStage[];
export const isLineStage = (stage: Stage): stage is LineStage =>
  (LINE_STAGES as readonly Stage[]).includes(stage);
const SHIP_ID = "surface:ship";

/**
 * 買ったつもりで足す機械（種類 type を置き場 layer に n 台）。merge があれば、そのうえ同じ置き場の
 * 機械を count 組まとめたつもりにする（tier 2：ティア1の10台 → 改良型、tier 3：改良型10台 → 上位型）。
 * まとめても台数分は変わらないので、まとめるだけなら n は 0。
 */
export interface ExtraMachines {
  type: string;
  layer: string;
  n: number;
  merge?: { tier: MergeTier; count: number };
}

type Counts = Pick<MachineIndex, "byType" | "totals" | "tiered">;

/**
 * 台数の索引に extra を足した写し（索引そのものは変えない）。写すのは種類の一覧と、その種類の
 * 置き場の一覧だけ。本当に買ったときの索引と同じ順に並ぶので、足し算の順も同じになる。
 */
function withExtra(idx: MachineIndex, extra: ExtraMachines): Counts {
  const byLayer = new Map(idx.byType.get(extra.type) ?? []);
  byLayer.set(extra.layer, (byLayer.get(extra.layer) ?? 0) + extra.n);
  const byType = new Map(idx.byType);
  byType.set(extra.type, byLayer);
  const totals = new Map(idx.totals);
  totals.set(extra.type, (totals.get(extra.type) ?? 0) + extra.n);
  let tiered = idx.tiered;
  if (extra.merge && extra.merge.count > 0) {
    const { tier, count } = extra.merge;
    const tl = new Map(idx.tiered.get(extra.type) ?? []);
    const [t2, t3] = tl.get(extra.layer) ?? [0, 0];
    tl.set(
      extra.layer,
      tier === 2 ? [t2 + count, t3] : [t2 - BALANCE.tierSize * count, t3 + count],
    );
    const copy = new Map(idx.tiered);
    copy.set(extra.type, tl);
    tiered = copy;
  }
  return { byType, totals, tiered };
}

/** 生産・電力を、ティア1の何台分として数えるか（台数分 n に、改良型・上位型の上乗せを足す）。 */
const OUT_EXTRA: readonly [number, number] = [
  tierOutput(2) - tierUnits(2),
  tierOutput(3) - tierUnits(3),
];
const POW_EXTRA: readonly [number, number] = [
  tierPower(2) - tierUnits(2),
  tierPower(3) - tierUnits(3),
];
const weighted = (n: number, t: TierCounts | undefined, w: readonly [number, number]) =>
  t ? n + t[0] * w[0] + t[1] * w[1] : n;
/**
 * 生産を、ティア1の何台分として数えるか：台数分 units に、改良型・上位型の数 tiers の上乗せを足す
 * （scanMachines と同じ数え方。いまの数字 core/live もこれを使う）。
 */
export const outputUnits = (units: number, tiers: TierCounts | undefined): number =>
  weighted(units, tiers, OUT_EXTRA);

export interface Scan {
  gen: number;
  use: number;
  efficiency: number;
  /**
   * 層（と 'surface'）ごと・工程ごとの処理能力。電力の効率込み。鉱石処理の機械と材料を作る機械
   * （stage "process" / "material"）は段ごとに違うので、工程ではなく機械の種類ごと。
   */
  caps: Map<string, Map<string, number>>;
  /** 掘削力/秒（全体倍率を掛ける前）。 */
  dig: number;
  /** 層の設定（オーバークロック・モジュール）で何かが変わる層の倍率。 */
  layerMuls: Map<string, LayerMuls>;
}

/** 置き場 layer の、工程（処理・材料の機械なら種類）key の処理能力。機械が無ければ 0。 */
export function capOf(caps: Scan["caps"], layer: string, key: string): number {
  return caps.get(layer)?.get(key) ?? 0;
}

/** 発電量と使う電力。まとめた機械は生産 ×1.2・電力 ×0.8（ティアごと）で数える。 */
function scanPower(
  idx: Counts,
  c: Content,
  eff: Effect[],
  layerMuls: Scan["layerMuls"],
): Pick<Scan, "gen" | "use"> {
  const puMult = mult(eff, { kind: "powerUse" });
  let gen = 0;
  let use = 0;
  for (const [type, n] of idx.totals) {
    const d = byId(c.machines, type);
    if (!d) continue;
    // まとめた機械が無ければ台数分のまま
    let outN = n;
    let powN = n;
    const tl = idx.tiered.get(type);
    if (tl) {
      for (const t of tl.values()) {
        outN = weighted(outN, t, OUT_EXTRA);
        powN = weighted(powN, t, POW_EXTRA);
      }
    }
    if (d.stage === "power") gen += outN * (d.output * mult(eff, { kind: "machine", id: d.id }));
    use += powN * (d.powerUse * puMult);
  }
  if (layerMuls.size === 0) return { gen, use };
  // 層の設定で電力が変わる分を足す（設定の無いときは上の足し算のまま）
  for (const [type, byLayer] of idx.byType) {
    const d = byId(c.machines, type);
    if (!d || !(d.powerUse > 0) || !affectedBySettings(d)) continue;
    const tl = idx.tiered.get(type);
    for (const [layer, m] of layerMuls) {
      if (m.power === 1) continue;
      const units = byLayer.get(layer);
      if (!units) continue;
      use += weighted(units, tl?.get(layer), POW_EXTRA) * (d.powerUse * puMult) * (m.power - 1);
    }
  }
  return { gen, use };
}

/** 電力の効率 efficiency で動かしたときの、工程ごとの処理能力と掘削力。 */
function scanOutput(
  idx: Counts,
  c: Content,
  eff: Effect[],
  layerMuls: Scan["layerMuls"],
  efficiency: number,
): Pick<Scan, "caps" | "dig"> {
  const caps = new Map<string, Map<string, number>>();
  let dig = 0;
  for (const [type, byLayer] of idx.byType) {
    const d = byId(c.machines, type);
    if (!d) continue;
    const unit =
      d.output *
      mult(eff, { kind: "machine", id: d.id }) *
      mult(eff, { kind: "stage", stage: d.stage }) *
      (d.powerUse > 0 ? efficiency : 1);
    const tl = idx.tiered.get(type);
    const settable = layerMuls.size > 0 && affectedBySettings(d);
    for (const [layer, units] of byLayer) {
      let n = weighted(units, tl?.get(layer), OUT_EXTRA);
      if (settable) {
        const m = layerMuls.get(layer);
        if (m) n *= outMulOf(d, m);
      }
      if (d.stage === "dig") {
        dig += n * unit;
        continue;
      }
      let byStage = caps.get(layer);
      if (!byStage) caps.set(layer, (byStage = new Map()));
      const key = d.stage === "process" || d.stage === "material" ? d.id : d.stage;
      byStage.set(key, (byStage.get(key) ?? 0) + n * unit);
    }
  }
  return { caps, dig };
}

/**
 * 電力・工程ごとの処理能力・掘削力をまとめる。機械を1台ずつなめず、種類×置き場の台数の索引
 * （machineIndex）から「台数分 × 1台分」で足す（機械が数千台でも軽く済むように）。まとめた機械
 * （改良型・上位型）は、生産をティアごとに ×tierOutputBonus、電力を ×tierPowerMul で数える。
 * まず電力の効率を決め（forcedEfficiency があればそれを使う）、次に効率込みの能力を足す。
 * 足す順が1台ずつのときと違うので、結果は最後の桁でずれることがある。テスト用にも公開する。
 * 層の設定（オーバークロック・モジュール：layer-settings.ts）は、その層に置いた機械（発電機を除く）の
 * 生産と電力に掛ける（電動の機械とそうでない機械で倍率が違う）。設定の無い層は何も変えない。
 */
export function scanMachines(
  s: GameState,
  c: Content,
  eff: Effect[],
  forcedEfficiency?: number,
  extra?: ExtraMachines,
): Scan {
  const idx = extra ? withExtra(machineIndex(s), extra) : machineIndex(s);
  const layerMuls = activeLayerMuls(s, c);
  const { gen, use } = scanPower(idx, c, eff, layerMuls);
  const efficiency = forcedEfficiency ?? (use <= gen ? 1 : gen / use);
  const { caps, dig } = scanOutput(idx, c, eff, layerMuls, efficiency);
  return { gen, use, efficiency, caps, dig, layerMuls };
}

function graphFrom(reached: readonly LayerDef[], caps: Scan["caps"]): ProductionGraph {
  const nodes: GraphNode[] = [];
  const edges: Array<[string, string]> = [];
  for (const l of reached) {
    for (const stage of LINE_STAGES) {
      nodes.push({
        id: `${l.id}:${stage}`,
        layer: l.id,
        stage,
        capacity: capOf(caps, l.id, stage),
      });
    }
    edges.push([`${l.id}:mine`, `${l.id}:transport`]);
    edges.push([`${l.id}:transport`, `${l.id}:smelt`]);
    edges.push([`${l.id}:smelt`, SHIP_ID]);
  }
  nodes.push({
    id: SHIP_ID,
    layer: "surface",
    stage: "ship",
    capacity: capOf(caps, "surface", "ship"),
  });
  return { nodes, edges };
}

/** 着いた層 reached のラインと、全層で共有する出荷の流れ。 */
interface SolvedFlows {
  /** `${層}:${工程}` ごと（出荷の詰まりを掛ける前）。 */
  flows: Map<string, NodeFlow>;
  ship: NodeFlow;
  /** 出荷が詰まっているとき、各層のラインが実際に流せる割合（0..1。詰まっていなければ 1）。 */
  shipScale: number;
}

function solveFlows(reached: readonly LayerDef[], caps: Scan["caps"]): SolvedFlows {
  const flows = computeFlows(graphFrom(reached, caps));
  const ship = flows.get(SHIP_ID)!;
  const shipScale = ship.inflow > 0 ? (ship.ore + ship.ingot) / ship.inflow : 1;
  return { flows, ship, shipScale };
}

/**
 * 工程ごとの処理能力と実際の流量（機械の説明に出す）。Rates と同じグラフから求める。
 * 採掘・運搬の「実際」は運搬で運ばれて出荷まで届く量、精錬の「実際」はインゴットにした量。
 */
export function stageFlows(s: GameState, c: Content): StageFlows {
  const { caps } = scanMachines(s, c, collectEffects(s, c));
  const reached = unlockedLayers(s, c);
  const { flows, ship, shipScale } = solveFlows(reached, caps);
  const layers: StageFlows["layers"] = new Map();
  for (const l of reached) {
    const tr = flows.get(`${l.id}:transport`)!;
    const sm = flows.get(`${l.id}:smelt`)!;
    const moved = (tr.ore + tr.ingot) * shipScale;
    layers.set(l.id, {
      mine: { capacity: capOf(caps, l.id, "mine"), flow: moved },
      transport: { capacity: capOf(caps, l.id, "transport"), flow: moved },
      smelt: { capacity: capOf(caps, l.id, "smelt"), flow: sm.ingot * shipScale },
    });
  }
  return {
    layers,
    ship: { capacity: capOf(caps, "surface", "ship"), flow: ship.ore + ship.ingot },
  };
}

export function computeRates(s: GameState, c: Content): Rates {
  return ratesWith(s, c);
}

/**
 * extra の機械を買ったとしたときのレート（状態は変えない）。computeRates と同じ計算で、
 * 本当に買ってから computeRates したときと同じ値になる。ショップの「買うと +◯/秒」に使う。
 */
export function ratesAfterBuying(s: GameState, c: Content, extra: ExtraMachines): Rates {
  return ratesWith(s, c, extra);
}

/** 鉱石処理：精錬へ届く鉱石（出荷の詰まり込み）を層ごとに処理する。材料は全層で共有。 */
function solveProcess(
  reached: readonly LayerDef[],
  caps: Scan["caps"],
  { flows, shipScale }: SolvedFlows,
): ProcessResult {
  return computeProcess(
    reached.map((l) => ({
      layer: l.id,
      input: flows.get(`${l.id}:smelt`)!.inflow * shipScale,
      caps: caps.get(l.id),
    })),
    (producer) => {
      let n = 0;
      for (const l of reached) n += capOf(caps, l.id, producer);
      return n;
    },
  );
}

/** 層 layer のラインを止めている工程（機械の無い層は null）。inflow は精錬へ届く品物。 */
function bottleneckOf(
  caps: Scan["caps"],
  layer: string,
  inflow: number,
  shipScale: number,
): Pick<LayerLine, "bottleneck" | "alsoLimits"> {
  if (!caps.has(layer)) return { bottleneck: null };
  // 出荷が足りない、または出荷所が無いのに品物が届いている：出荷がボトルネック
  if (inflow > 0 && shipScale < 0.999) return { bottleneck: "ship" };
  const mineCap = capOf(caps, layer, "mine");
  const transCap = capOf(caps, layer, "transport");
  // 採掘と運搬がちょうど同じ：どちらも詰まっている（片方だけ買っても増えない。試遊の声：
  // ショップの行が互いに相手を「ボトルネック」と指していた）
  if (mineCap > 0 && Math.abs(transCap - mineCap) <= 1e-9 * mineCap) {
    return { bottleneck: "mine", alsoLimits: "transport" };
  }
  return { bottleneck: transCap < mineCap ? "transport" : "mine" };
}

function ratesWith(s: GameState, c: Content, extra?: ExtraMachines): Rates {
  const eff = collectEffects(s, c);
  const { gen, use, efficiency, caps, dig, layerMuls } = scanMachines(s, c, eff, undefined, extra);
  const gm = mult(eff, { kind: "global" });
  const reached = unlockedLayers(s, c);
  const solved = solveFlows(reached, caps);
  const { flows, shipScale } = solved;
  const process = solveProcess(reached, caps, solved);

  const lines: LayerLine[] = [];
  let moneyPerSec = 0;
  for (const l of reached) {
    const smelt = flows.get(`${l.id}:smelt`)!;
    const ore = smelt.ore * shipScale;
    const ingot = smelt.ingot * shipScale;
    // 生産性モジュール：その層の品物の値段が上がる（流れが別の所で詰まっていても効く）
    const value = layerMuls.get(l.id)?.value ?? 1;
    const proc = process.lines.get(l.id);
    let money = (ore * l.oreValue + ingot * l.ingotValue) * gm * value;
    // 鉱石処理：処理した分だけ品物の値段が上がる（運ぶ量・出荷する量は変わらない）
    if (proc) money *= proc.mul;
    moneyPerSec += money;
    lines.push({
      layer: l.id,
      ore,
      ingot,
      moneyPerSec: money,
      ...bottleneckOf(caps, l.id, smelt.inflow, shipScale),
      smeltShort: capOf(caps, l.id, "smelt") < smelt.inflow - 1e-9,
      ...(proc ? { process: proc } : {}),
    });
  }

  const layer = currentLayer(s.depth, c);
  const clickMult = mult(eff, { kind: "click" });
  const clickPower = BALANCE.clickPowerBase * clickMult;

  return {
    moneyPerSec,
    digPower: dig * gm,
    digMetersPerSec: (dig * gm) / layer.hardness,
    clickPower,
    clickMoney: BALANCE.clickMoneyBase * clickMult * layer.oreValue * gm,
    powerGen: gen,
    powerUse: use,
    powerEfficiency: efficiency,
    lines,
    materials: process.materials,
  };
}

/**
 * computeRates が読むものすべて（機械・買った効果（部品の強化も）・機械レベル・設計図・実績の数・
 * 季節の鉱石の数・工場都市の段階・家の家具（持っている数と置いたもの）・猫の機嫌のしきい値・効いているフィーバー・着いた層・層の設定）を1つの文字列にしたもの。
 * 同じなら結果も同じ。
 */
function ratesKey(s: GameState, c: Content): string {
  let reached = 0;
  for (const l of c.layers) if (l.startDepth <= s.depth) reached++;
  let fever = "";
  for (const f of s.fever.active) {
    if (f.endsAt > s.now && (f.kind === "frenzy" || f.kind === "drillRush")) fever += `${f.kind},`;
  }
  for (const sp of s.fever.specials) {
    if (sp.endsAt > s.now) fever += `${sp.stage}:${sp.mul},`;
  }
  let levels = "";
  for (const [id, lvl] of Object.entries(s.machineLevels)) levels += `${id}:${lvl},`;
  return [
    machineIndex(s).version,
    s.upgrades.join(),
    s.cat.upgrades.join(),
    s.blueprints.upgrades.join(),
    s.craft.upgrades.join(),
    s.seasons.found.length,
    s.city.built,
    s.house.owned.length,
    s.house.placed.join(),
    levels,
    s.blueprints.total,
    s.achievements.length,
    isCatHappy(s) ? 1 : 0,
    fever,
    reached,
    currentLayer(s.depth, c).id,
    layerSettingsKey(s, c),
  ].join("|");
}

const memo = new WeakMap<GameState, { c: Content; key: string; rates: Rates }>();

/**
 * computeRates と同じ値。読むものが変わっていなければ前回の結果（同じオブジェクト）を返す。
 * ティック・HUD・地図がこれを使い、状態が変わったときだけ1回計算する。結果は書き換えないこと。
 */
export function ratesFor(s: GameState, c: Content): Rates {
  const key = ratesKey(s, c);
  const m = memo.get(s);
  if (m && m.c === c && m.key === key) return m.rates;
  const rates = computeRates(s, c);
  memo.set(s, { c, key, rates });
  return rates;
}
