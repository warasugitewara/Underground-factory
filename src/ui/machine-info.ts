// マップの機械にカーソルを合わせた（タップした）ときの説明カードの中身と置き場所（純粋。DOM に触らない）。
import { byId, t } from "../content";
import type { Content, MachineDef, Stage } from "../content";
import { ownedCount } from "../core/actions";
import { collectEffects, mult } from "../core/effects";
import { activeLayerMuls, affectedBySettings, settingOf } from "../core/layer-settings";
import { tierCountsAt } from "../core/machine-index";
import { formatJa } from "../core/numbers";
import { machineBreakdown, machineNow } from "../core/live";
import {
  ratesFor,
  stageFlows,
  type LayerLine,
  type LineStage,
  type Rates,
  type StageFlow,
} from "../core/rates";
import { tierPower } from "../core/tier";
import type { GameState } from "../core/types";
import { digRate } from "./gain-text";
import { processShortTexts } from "./process-view";
import { nameOf } from "./text";

export interface InfoLine {
  text: string;
  tone?: "warn";
}
export interface MachineInfoView {
  name: string;
  desc: string;
  /** 置いてある層の名前（地上・最前線も）。 */
  place: string;
  /** 「工程：採掘」 */
  stage: string;
  /** 何に作用しているか。 */
  role: string;
  /** 「この層に 3台」（台数分：改良型は10台、上位型は100台と数える）。 */
  count: string;
  /** 説明を出している機械がまとめた機械なら「改良型・10台分」。 */
  tier: string | null;
  lines: InfoLine[];
  /** この工程が層のボトルネックのときだけ。 */
  bottleneck: string | null;
  /** 倍率の内訳（×1 の部分は出さない。「強化 ×2」…）。猫の機械は空。 */
  breakdown: string[];
  /** 「合計 ×3.5」（猫の機械は null）。 */
  total: string | null;
  /** 「いま 12/秒」：この層のこの種類の機械が、いま全部で出している量（猫の機械は null）。 */
  live: string | null;
}

function placeName(layer: string, c: Content): string {
  if (layer === "surface" || layer === "frontier") return t(`info.place.${layer}`);
  return nameOf(c.layers, layer);
}

function countKey(layer: string): string {
  if (layer === "surface" || layer === "frontier") return `info.count.${layer}`;
  return "info.count.layer";
}

const flowText = (key: string, f: StageFlow) =>
  t(key, { cap: formatJa(f.capacity), flow: formatJa(f.flow) });

/** 倍率を短く（×1、×1.5、×2.25）。 */
const mulText = (m: number) => String(Number(m.toFixed(2)));

/** 工程の行（能力と、いま実際に流れている量など）と、この工程がボトルネックならその文。 */
type StageInfo = Pick<MachineInfoView, "lines" | "bottleneck">;

/** 層のラインの工程 stage がボトルネックなら、その文。 */
function lineBottleneck(stage: LineStage, line: LayerLine): string | null {
  const { bottleneck, alsoLimits } = line;
  if (bottleneck !== stage && alsoLimits !== stage) return null;
  const name = t(`stage.${stage}`);
  // 採掘と運搬がちょうど同じだけ詰まっているとき：片方だけ増やしても増えないので、もう片方も書く
  const other = bottleneck === stage ? alsoLimits : bottleneck;
  return other
    ? t("info.bottleneck.both", { stage: name, other: t(`stage.${other}`) })
    : t("info.bottleneck", { stage: name });
}

/** 採掘・運搬・精錬：その層の工程の能力と、実際に流れている量。 */
function lineStageInfo(
  s: GameState,
  c: Content,
  stage: LineStage,
  layer: string,
  rates: Rates,
): StageInfo {
  const lines: InfoLine[] = [];
  const f = stageFlows(s, c).layers.get(layer)?.[stage];
  if (f) lines.push({ text: flowText("info.flow", f) });
  const line = rates.lines.find((l) => l.layer === layer);
  if (stage === "smelt" && line?.smeltShort && line.ingot > 0) {
    lines.push({ text: t("info.smeltShort"), tone: "warn" });
  }
  return { lines, bottleneck: line ? lineBottleneck(stage, line) : null };
}

/** 鉱石処理の段：その層のこの段の能力と、実際に処理している量。材料が足りなければその割合。 */
function processLines(c: Content, type: string, layer: string, rates: Rates): InfoLine[] {
  const proc = rates.lines.find((l) => l.layer === layer)?.process;
  const st = proc?.stages.find((x) => x.machine === type);
  if (!st) return [];
  return [
    { text: flowText("info.flow", st) },
    ...processShortTexts(c, [st]).map((text): InfoLine => ({ text, tone: "warn" })),
  ];
}

/** 機械 def の工程が、いまどれだけ働いているか（工程ごとに見せるものが違う）。 */
function stageInfo(
  s: GameState,
  c: Content,
  def: MachineDef,
  layer: string,
  rates: Rates,
): StageInfo {
  const only = (lines: InfoLine[]): StageInfo => ({ lines, bottleneck: null });
  switch (def.stage) {
    case "mine":
    case "transport":
    case "smelt":
      return lineStageInfo(s, c, def.stage, layer, rates);
    case "ship":
      return {
        lines: [{ text: flowText("info.flow.ship", stageFlows(s, c).ship) }],
        bottleneck: rates.lines.some((l) => l.bottleneck === "ship")
          ? t("info.bottleneck.ship", { stage: t("stage.ship") })
          : null,
      };
    case "dig":
      return only([{ text: t("info.dig", { rate: digRate(rates.digMetersPerSec) }) }]);
    case "power": {
      const { powerGen, powerUse } = rates;
      return only([
        { text: t("info.power.gen", { gen: formatJa(powerGen), use: formatJa(powerUse) }) },
      ]);
    }
    case "process":
      return only(processLines(c, def.id, layer, rates));
    case "material": {
      // 材料：全層の合計で、作る量と使う量
      const m = rates.materials.find((x) => x.producer === def.id);
      if (!m) return only([]);
      const flow = { capacity: m.supply, flow: m.used };
      return only([{ text: flowText("info.flow.material", flow) }]);
    }
    case "cat":
      return only([]);
  }
}

/** 層 layer の設定の名前の一行「層の設定：オーバークロック・速度」。 */
function settingText(s: GameState, layer: string): string {
  const set = settingOf(s, layer);
  const names = [
    ...(set.overclock ? [t("ui.layer.overclock")] : []),
    ...set.modules.map((k) => t(`module.${k}.name`)),
  ];
  return t("info.layerSet", { list: names.join("・") });
}

/** 使う電力の行（足りなければ、その効率も）。settingMul は層の設定で増える（減る）分。 */
function powerLines(
  s: GameState,
  c: Content,
  def: MachineDef,
  layer: string,
  settingMul: number,
  efficiency: number,
): InfoLine[] {
  if (!(def.powerUse > 0)) return [{ text: t("info.power.none") }];
  const each = def.powerUse * mult(collectEffects(s, c), { kind: "powerUse" }) * settingMul;
  // まとめた機械は電力が少ない（ティア1の何台分の電力か）
  const [t1, t2, t3] = tierCountsAt(s, def.id, layer);
  const units = t1 + t2 * tierPower(2) + t3 * tierPower(3);
  const total = {
    text: t("info.power.use", { total: formatJa(each * units), each: formatJa(each) }),
  };
  if (!(efficiency < 1)) return [total];
  const pct = Math.floor(efficiency * 100);
  return [total, { text: t("info.power.short", { pct }), tone: "warn" }];
}

/** 「いま 12/秒」。猫の機械（now が null）には無い。 */
function liveText(stage: Stage, now: number | null): string | null {
  if (now === null) return null;
  if (stage === "dig") return t("info.live.dig", { rate: digRate(now) });
  if (stage === "power") return t("info.live.power", { rate: formatJa(now) });
  return t("info.live", { rate: formatJa(now) });
}

/** type の機械が layer に 1 台も無ければ null。target.tier は説明を出している機械のティア。 */
export function machineInfo(
  s: GameState,
  c: Content,
  target: { type: string; layer: string; tier?: number },
): MachineInfoView | null {
  const def = byId(c.machines, target.type);
  if (!def) return null;
  const { layer } = target;
  // 台数は層ごと（値段もその層の台数で決まる：core/actions の machinePrice）
  const n = ownedCount(s, def.id, layer);
  if (n === 0) return null;
  const tier = target.tier === 2 || target.tier === 3 ? target.tier : 1;

  const rates = ratesFor(s, c);
  const flow = stageInfo(s, c, def, layer, rates);
  const lines = [...flow.lines];
  if (def.homeLayer !== undefined) {
    const home = nameOf(c.layers, def.homeLayer);
    lines.push({ text: t("ui.home.why", { layer: home, why: t(`machine.${def.id}.home`) }) });
  }
  // 層の設定（オーバークロック・モジュール）：効いていればその名前と、電力・生産の倍率（rates と同じ）
  const setting = affectedBySettings(def) ? activeLayerMuls(s, c).get(layer) : undefined;
  if (setting) lines.push({ text: settingText(s, layer) });
  if (def.stage !== "power") {
    lines.push(...powerLines(s, c, def, layer, setting?.power ?? 1, rates.powerEfficiency));
  }

  // 倍率の内訳と合計（rates が使う倍率と同じ：core/live の breakdownOf）
  const b = machineBreakdown(s, c, def.id, layer, tier);
  return {
    name: t(def.nameKey),
    desc: t(def.descKey),
    place: placeName(layer, c),
    stage: t("info.stage", { stage: t(`stage.${def.stage}`) }),
    role: t(`info.role.${def.stage}`),
    count: t(countKey(layer), { n }),
    tier: tier === 1 ? null : t(`ui.tier.${tier}`),
    lines,
    bottleneck: flow.bottleneck,
    breakdown: (b?.parts ?? []).map((p) =>
      t("info.part", {
        name: t(p.key === "tier" ? `info.part.tier.${tier}` : `info.part.${p.key}`),
        mul: mulText(p.mul),
      }),
    ),
    total: b ? t("info.total", { mul: mulText(b.total) }) : null,
    live: liveText(def.stage, machineNow(s, c, def.id, layer, rates)),
  };
}

type Pt = { x: number; y: number };
export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** カードをポインタの右下に。はみ出すなら左／上へ返し、最後は bounds の中に収める。 */
export function placeCard(
  at: Pt,
  size: { w: number; h: number },
  b: Bounds,
  gap = 16,
): { left: number; top: number } {
  let left = at.x + gap;
  if (left + size.w > b.right) left = at.x - gap - size.w;
  let top = at.y + gap;
  if (top + size.h > b.bottom) top = at.y - gap - size.h;
  const fit = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  return {
    left: fit(left, b.left, b.right - size.w),
    top: fit(top, b.top, b.bottom - size.h),
  };
}
