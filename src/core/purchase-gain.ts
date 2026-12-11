// 買うと何が増えるか（ショップの「買うと +◯/秒」）。状態は変えない。
import type { Content, EffectTarget, MachineDef, Stage } from "../content";
import type { NodeStage } from "./graph";
import { countOf, stageCountAt } from "./machine-index";
import { computeRates, ratesAfterBuying, ratesFor, type LayerLine, type Rates } from "./rates";
import type { GameState } from "./types";

/** 買ってもお金が増えない（減る）わけ。 */
export type GainReason =
  /** その層では別の工程が詰まっている（「今は運搬がボトルネック」）。 */
  | { kind: "bottleneck"; stage: NodeStage }
  /** 電力が足りず、電気で動く機械が遅くなる。 */
  | { kind: "power" }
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

/** 層のライン line で、工程 stage を増やしても増えないわけ（買った後のレートで見る）。 */
function lineReason(stage: Stage, line: LayerLine | undefined): GainReason | null {
  if (!line) return null;
  if (line.bottleneck === "ship") return { kind: "ship" };
  if (stage === "smelt" && line.ore + line.ingot > 0) return { kind: "smeltSpare" };
  if (line.bottleneck && line.bottleneck !== stage) {
    return { kind: "bottleneck", stage: line.bottleneck };
  }
  return null;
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
      for (const line of lines) {
        const r = lineReason(stage, line);
        if (r) return r;
      }
      return { kind: "other" };
    default:
      return null;
  }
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
  return cached(s, c, `m\u0000${def.id}\u0000${layer}\u0000${n}`, (base) => {
    const after = ratesAfterBuying(s, c, { type: def.id, layer, n });
    const d = diff(base, after);
    let reason: GainReason | null = null;
    if (d.money <= 0) {
      reason =
        def.powerUse > 0 && after.powerEfficiency < 1
          ? { kind: "power" }
          : stageReason(def.stage, base, after, [after.lines.find((l) => l.layer === layer)]);
    }
    return { ...d, reason };
  });
}

/** 効果の対象の工程（"global" は全体、null はレートに効かないもの）。 */
function targetStage(t: EffectTarget, c: Content): Stage | "global" | null {
  if (t.kind === "machine") return c.machines.find((m) => m.id === t.id)?.stage ?? null;
  if (t.kind === "stage") return t.stage;
  if (t.kind === "powerUse") return "power";
  if (t.kind === "global") return "global";
  return null;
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
