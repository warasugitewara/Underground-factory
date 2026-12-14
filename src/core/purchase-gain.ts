// 買うと何が増えるか（ショップの「買うと +◯/秒」）。状態は変えない。
import type { Content, EffectTarget, MachineDef, Stage } from "../content";
import { PROCESS_CHAIN, type MaterialId } from "../content/process";
import type { NodeStage } from "./graph";
import { affectedBySettings, mulsOf, settingOf } from "./layer-settings";
import { countOf, stageCountAt } from "./machine-index";
import {
  computeRates,
  ratesAfterBuying,
  ratesFor,
  type ExtraMachines,
  type LayerLine,
  type Rates,
} from "./rates";
import type { MergeTier } from "./tier";
import type { GameState, LayerSetting } from "./types";

/** 買ってもお金が増えない（減る）わけ。 */
export type GainReason =
  /**
   * その層では別の工程が詰まっている（「いまは運搬がボトルネック」）。layer は、効果の対象が
   * いくつもの層にあって層ごとにわけが違うときだけ、いちばん稼いでいる層（「岩盤：運搬が…」）。
   */
  | { kind: "bottleneck"; stage: NodeStage; layer?: string }
  /**
   * 買う工程と stage がちょうど同じだけ詰まっている（片方だけ増やしても増えない。一緒に増やす）。
   * layer は bottleneck と同じ。
   */
  | { kind: "together"; stage: NodeStage; layer?: string }
  /** 電力がもう足りず、電気で動く機械が遅くなっている。 */
  | { kind: "power" }
  /** 買うと電力が足りなくなり、電気で動く機械が遅くなる。 */
  | { kind: "powerRunsOut" }
  /** 効果の対象の機械をまだ1台も置いていない。 */
  | { kind: "notPlaced" }
  /** 出荷が上限（全層で共有）。 */
  | { kind: "ship" }
  /** 出荷はまだ余っている。 */
  | { kind: "shipSpare" }
  /** 鉱石はもう全部インゴットにしている。 */
  | { kind: "smeltSpare" }
  /** 電力はもう足りている。 */
  | { kind: "powerSpare" }
  /** 掘削機：深さが進む（お金は増えない）。 */
  | { kind: "dig" }
  /** 鉱石処理：この段の材料が足りない。 */
  | { kind: "material"; material: MaterialId }
  /** 鉱石処理の材料：もう使う分より多く作っている（使う機械が無いときも）。 */
  | { kind: "materialSpare"; material: MaterialId }
  /** 鉱石処理：前の段（machine）が、届いた鉱石を全部は処理していない（その段の機械が無い・足りない）。 */
  | { kind: "processBefore"; machine: string }
  /** 鉱石処理：この段はもう、届く鉱石を全部処理している。 */
  | { kind: "processSpare" }
  /** ほかのわけで増えない（まだお金の入る流れが無いなど）。 */
  | { kind: "other" };

export interface PurchaseGain {
  /** お金/秒の増え方（電力が足りなくなると負にもなる）。計算の誤差の範囲なら 0。 */
  money: number;
  /** 掘る速さ（m/秒）の増え方。 */
  meters: number;
  /** 発電量の増え方。 */
  power: number;
  /** クリック1回のお金の増え方。 */
  click: number;
  /** お金がほとんど増えない（または減る）ときのわけ。増えるとき・わけが無いときは null。 */
  reason: GainReason | null;
}

/** 状態が変わる（レートが作り直される）たびに捨てる、行ごとの見積もり。 */
const memo = new WeakMap<Rates, Map<string, PurchaseGain>>();
/** まとめ買い「最大」は台数がお金とともに変わるので、溜まりすぎたら捨てる。 */
const MEMO_MAX = 256;

function cached(s: GameState, c: Content, key: string, f: (base: Rates) => PurchaseGain) {
  const base = ratesFor(s, c);
  let m = memo.get(base);
  if (!m) memo.set(base, (m = new Map()));
  let g = m.get(key);
  if (!g) {
    if (m.size >= MEMO_MAX) m.clear();
    g = f(base);
    m.set(key, g);
  }
  return g;
}

/** お金の増え方。計算の誤差の範囲（いまのお金/秒の 1e-12 まで）は 0 にする。 */
function moneyDiff(base: Rates, after: Rates): number {
  const d = after.moneyPerSec - base.moneyPerSec;
  return Math.abs(d) <= 1e-12 * Math.max(1, base.moneyPerSec) ? 0 : d;
}

function diff(base: Rates, after: Rates): Omit<PurchaseGain, "reason"> {
  return {
    money: moneyDiff(base, after),
    meters: after.digMetersPerSec - base.digMetersPerSec,
    power: after.powerGen - base.powerGen,
    click: after.clickMoney - base.clickMoney,
  };
}

/** いまのライン before で、工程 stage が流れを止めている（同じだけ詰まっている工程も含む）か。 */
const limits = (before: LayerLine | undefined, stage: Stage) =>
  !!before && (before.bottleneck === stage || before.alsoLimits === stage);

/**
 * 層のライン line で、工程 stage を増やしても増えないわけ（買った後のレートで見る）。before はいまの
 * ライン：stage がいまも流れを止めているのに増えないなら、別の工程がちょうど同じだけ詰まっている
 * （「一緒に増やす」。買った後のボトルネックだけを言うと、行ごとに相手を指し合ってしまう）。
 */
function lineReason(
  stage: Stage,
  line: LayerLine | undefined,
  before?: LayerLine,
): GainReason | null {
  if (!line) return null;
  if (line.bottleneck === "ship") return { kind: "ship" };
  // 電力不足（呼ぶ前に見る）と出荷の上限（すぐ上）ではないのに、鉱石が流れていて精錬を足しても
  // 増えない：流れてくる鉱石はもう全部インゴットにしている
  if (stage === "smelt" && line.ore + line.ingot > 0) return { kind: "smeltSpare" };
  if (line.bottleneck && line.bottleneck !== stage) {
    if (limits(before, stage)) return { kind: "together", stage: line.bottleneck };
    return { kind: "bottleneck", stage: line.bottleneck };
  }
  return null;
}

const named = (r: GainReason): r is Extract<GainReason, { kind: "bottleneck" | "together" }> =>
  r.kind === "bottleneck" || r.kind === "together";

const sameReason = (a: GainReason, b: GainReason) =>
  a.kind === b.kind && (!named(a) || (named(b) && a.stage === b.stage));

/**
 * 層のライン lines（効果の対象がある層）で、工程 stage を増やしても増えないわけ。いちばん稼いでいる
 * 層のわけを使い、層ごとにわけが違うボトルネックなら、その層の名前を付ける。
 */
function linesReason(stage: Stage, lines: (LayerLine | undefined)[], base: Rates): GainReason {
  const found: { r: GainReason; line: LayerLine }[] = [];
  for (const line of lines) {
    const before = line && base.lines.find((l) => l.layer === line.layer);
    const r = line ? lineReason(stage, line, before) : null;
    if (r && line) found.push({ r, line });
  }
  if (found.length === 0) return { kind: "other" };
  found.sort((a, b) => b.line.moneyPerSec - a.line.moneyPerSec);
  const top = found[0]!;
  if (named(top.r) && found.some((f) => !sameReason(f.r, top.r))) {
    return { ...top.r, layer: top.line.layer };
  }
  return top.r;
}

/** 工程 stage を増やしても増えないわけ。lines は見る層のライン（採掘・運搬・精錬のときだけ使う）。 */
function stageReason(
  stage: Stage,
  base: Rates,
  after: Rates,
  lines: (LayerLine | undefined)[],
): GainReason | null {
  switch (stage) {
    case "dig":
      return { kind: "dig" };
    case "power":
      return base.powerEfficiency >= 1 ? { kind: "powerSpare" } : { kind: "other" };
    case "ship":
      return { kind: "shipSpare" };
    case "mine":
    case "transport":
    case "smelt":
      return linesReason(stage, lines, base);
    default:
      return null;
  }
}

/**
 * 鉱石処理の機械・材料を作る機械を増やしても増えないわけ（買った後のレートで見る）。処理の段は、
 * 手前から順に：この段の材料が足りない → 前の段が届いた鉱石を全部は処理していない（前の段の機械が無い・
 * 足りない・材料が足りない）→ 鉱石がまだ流れてこない（ラインのボトルネック）→ この段はもう全部処理している。
 * 材料：もう使う分より多く作っている（使う機械が無いときも）。
 */
function processReason(def: MachineDef, after: Rates, layer: string): GainReason | null {
  const k = PROCESS_CHAIN.findIndex((st) => st.machine === def.id);
  if (def.stage === "process" && k >= 0) {
    const line = after.lines.find((l) => l.layer === layer);
    const proc = line?.process;
    const st = proc?.stages[k];
    if (st?.material && st.demand > 0 && st.supplied < 1) {
      return { kind: "material", material: st.material };
    }
    const input = proc?.input ?? 0;
    if (proc && input > 0) {
      const tol = 1e-9 * input;
      for (let j = 0; j < k; j++) {
        const prev = proc.stages[j]!;
        if (prev.flow < input - tol) return { kind: "processBefore", machine: prev.machine };
      }
      return { kind: "processSpare" };
    }
    // 鉱石が流れてこない：ラインのわけ（出荷・採掘や運搬のボトルネック）
    if (line?.bottleneck === "ship") return { kind: "ship" };
    if (line?.bottleneck) return { kind: "bottleneck", stage: line.bottleneck };
    return { kind: "other" };
  }
  const m = after.materials.find((x) => x.producer === def.id);
  return m ? { kind: "materialSpare", material: m.id } : null;
}

/** extra の機械を足した（まとめた）ときの増え方と、増えないわけ。 */
function extraGain(
  s: GameState,
  c: Content,
  def: MachineDef,
  extra: ExtraMachines,
  base: Rates,
): PurchaseGain {
  const after = ratesAfterBuying(s, c, extra);
  const d = diff(base, after);
  let reason: GainReason | null = null;
  if (d.money <= 0) {
    if (def.powerUse > 0 && after.powerEfficiency < 1) {
      reason = base.powerEfficiency < 1 ? { kind: "power" } : { kind: "powerRunsOut" };
    } else if (def.stage === "process" || def.stage === "material") {
      reason = processReason(def, after, extra.layer);
    } else {
      reason = stageReason(def.stage, base, after, [
        after.lines.find((l) => l.layer === extra.layer),
      ]);
    }
  }
  return { ...d, reason };
}

/**
 * def を置き場 layer に n 台買ったら、いまより何が増えるか。本当に買ってから computeRates したのと
 * 同じ値（機械の台数の索引に n 台足した写しで計算する）。状態が変わるまで同じ結果を使い回す。
 */
export function machineGain(
  s: GameState,
  c: Content,
  def: MachineDef,
  layer: string,
  n: number,
): PurchaseGain {
  return cached(s, c, `m\u0000${def.id}\u0000${layer}\u0000${n}`, (base) =>
    extraGain(s, c, def, { type: def.id, layer, n }, base),
  );
}

/**
 * 置き場 layer の def の機械を tier に count 組まとめたら、いまより何が増えるか（まとめた機械は生産が増え、
 * 電力が減る）。本当にまとめてから computeRates したのと同じ値。状態が変わるまで同じ結果を使い回す。
 */
export function mergeGain(
  s: GameState,
  c: Content,
  def: MachineDef,
  layer: string,
  tier: MergeTier,
  count: number,
): PurchaseGain {
  return cached(s, c, `g\u0000${def.id}\u0000${layer}\u0000${tier}\u0000${count}`, (base) =>
    extraGain(s, c, def, { type: def.id, layer, n: 0, merge: { tier, count } }, base),
  );
}

/** 効果の対象の工程（"global" は全体、null はレートに効かないもの）。 */
function targetStage(t: EffectTarget, c: Content): Stage | "global" | null {
  if (t.kind === "machine") return c.machines.find((m) => m.id === t.id)?.stage ?? null;
  if (t.kind === "stage") return t.stage;
  if (t.kind === "powerUse") return "power";
  if (t.kind === "global") return "global";
  return null;
}

/** 効果の対象（機械か工程）の機械を1台でも置いているか。それ以外の対象は true。 */
function placed(s: GameState, c: Content, t: EffectTarget): boolean {
  if (t.kind === "machine") return countOf(s, t.id) > 0;
  if (t.kind === "stage")
    return c.machines.some((d) => d.stage === t.stage && countOf(s, d.id) > 0);
  return true;
}

/**
 * 効果（ワンオフのアップグレード）id を買ったら、いまより何が増えるか。本当に買ってから
 * computeRates したのと同じ値。状態が変わるまで同じ結果を使い回す。
 */
export function upgradeGain(s: GameState, c: Content, id: string): PurchaseGain {
  return cached(s, c, `u\u0000${id}`, (base) => {
    const u = c.upgrades.find((x) => x.id === id);
    if (!u || s.upgrades.includes(id)) return { ...diff(base, base), reason: null };
    // 効果の一覧だけを差し替えた浅い写し（機械の配列は同じなので、台数の索引も使い回す）
    const after = computeRates({ ...s, upgrades: [...s.upgrades, id] }, c);
    const d = diff(base, after);
    let reason: GainReason | null = null;
    if (d.money <= 0 && !(d.click > 0)) {
      const t = u.effects[0]?.target;
      const stage = t ? targetStage(t, c) : null;
      if (stage === "global") reason = { kind: "other" };
      else if (stage !== null && t && !placed(s, c, t)) reason = { kind: "notPlaced" };
      else if (stage !== null) {
        // 対象の機械が置いてある層のラインを見る
        const has = (layer: string) =>
          t!.kind === "machine"
            ? countOf(s, t!.id, layer) > 0
            : stageCountAt(s, c, layer, stage) > 0;
        const lines = after.lines.filter((l) => has(l.layer));
        reason = stageReason(stage, base, after, lines);
      }
    }
    return { ...d, reason };
  });
}

/**
 * 部品の強化（I6）id を買ったら、いまより何が増えるか。upgradeGain と同じく、本当に買ってから
 * computeRates したのと同じ値（増えないときのわけは付けない）。
 */
export function partUpgradeGain(s: GameState, c: Content, id: string): PurchaseGain {
  return cached(s, c, `p\u0000${id}`, (base) => {
    if (!c.partUpgrades.some((x) => x.id === id) || s.craft.upgrades.includes(id))
      return { ...diff(base, base), reason: null };
    const craft = { ...s.craft, upgrades: [...s.craft.upgrades, id] };
    const d = diff(base, computeRates({ ...s, craft }, c));
    return { ...d, reason: null };
  });
}

/**
 * 層 layer の設定（オーバークロック・モジュール）を next に変えたら、いまより何が増えるか（減るか）。
 * 本当に変えてから computeRates したのと同じ値。状態が変わるまで同じ結果を使い回す。増えないときのわけ：
 * 効く機械を置いていない、電力が足りない（足りなくなる）、電力はもう足りている（電力だけ減らすとき）、
 * その層のラインが別の所（出荷・別の工程）で詰まっている。
 */
export function settingGain(
  s: GameState,
  c: Content,
  layer: string,
  next: Readonly<LayerSetting>,
): PurchaseGain {
  const key = `l\u0000${layer}\u0000${next.overclock ? 1 : 0}\u0000${next.modules.join("+")}`;
  return cached(s, c, key, (base) => {
    // 設定だけを差し替えた浅い写し（機械の配列は同じなので、台数の索引も使い回す）
    const after = computeRates(
      { ...s, layerSettings: { ...s.layerSettings, [layer]: { ...next } } },
      c,
    );
    const d = diff(base, after);
    let reason: GainReason | null = null;
    const from = mulsOf(settingOf(s, layer));
    const to = mulsOf(next);
    const short = to.power > from.power && after.powerEfficiency < 1;
    // 減るとき：電力が足りない（足りなくなる）ならそのわけ。ほかは変えたこと（遅くした・外した）そのもの
    if (d.money < 0 && short) {
      reason = base.powerEfficiency < 1 ? { kind: "power" } : { kind: "powerRunsOut" };
    } else if (d.money === 0) {
      // 効く機械：電動の機械（生産性は電動でない機械と品物の値段にも効く）
      const plainToo = from.plainOut !== to.plainOut || from.value !== to.value;
      const has = c.machines.some(
        (m) => affectedBySettings(m) && (m.powerUse > 0 || plainToo) && countOf(s, m.id, layer) > 0,
      );
      const line = after.lines.find((l) => l.layer === layer);
      if (!has) reason = { kind: "notPlaced" };
      else if (short) {
        reason = base.powerEfficiency < 1 ? { kind: "power" } : { kind: "powerRunsOut" };
      } else if (to.power < from.power && to.out === from.out && to.value === from.value) {
        reason = base.powerEfficiency >= 1 ? { kind: "powerSpare" } : { kind: "other" };
      } else if (line?.bottleneck === "ship") reason = { kind: "ship" };
      else if (line?.bottleneck) reason = { kind: "bottleneck", stage: line.bottleneck };
      else reason = { kind: "other" };
    }
    return { ...d, reason };
  });
}
