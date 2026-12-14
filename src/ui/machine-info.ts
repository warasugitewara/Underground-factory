// マップの機械にカーソルを合わせた（タップした）ときの説明カードの中身と置き場所（純粋。DOM に触らない）。
import { t } from "../content";
import type { Content, Stage } from "../content";
import { ownedCount } from "../core/actions";
import { collectEffects, mult } from "../core/effects";
import { activeLayerMuls, affectedBySettings, settingOf } from "../core/layer-settings";
import { tierCountsAt } from "../core/machine-index";
import { formatJa } from "../core/numbers";
import { machineBreakdown, machineNow } from "../core/live";
import { ratesFor, stageFlows, type StageFlow } from "../core/rates";
import { digRate } from "./shop-rows";
import { tierPower } from "../core/tier";
import { processShortTexts } from "./shop-rows";
import type { GameState } from "../core/types";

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

const LINE_STAGES: readonly Stage[] = ["mine", "transport", "smelt"];

function placeName(layer: string, c: Content): string {
  if (layer === "surface" || layer === "frontier") return t(`info.place.${layer}`);
  const l = c.layers.find((x) => x.id === layer);
  return l ? t(l.nameKey) : layer;
}

function countKey(layer: string): string {
  if (layer === "surface" || layer === "frontier") return `info.count.${layer}`;
  return "info.count.layer";
}

const flowText = (key: string, f: StageFlow) =>
  t(key, { cap: formatJa(f.capacity), flow: formatJa(f.flow) });

/** 倍率を短く（×1、×1.5、×2.25）。 */
const mulText = (m: number) => String(Number(m.toFixed(2)));

/** type の機械が layer に 1 台も無ければ null。target.tier は説明を出している機械のティア。 */
export function machineInfo(
  s: GameState,
  c: Content,
  target: { type: string; layer: string; tier?: number },
): MachineInfoView | null {
  const def = c.machines.find((m) => m.id === target.type);
  if (!def) return null;
  // 台数は層ごと（値段もその層の台数で決まる：core/actions の machinePrice）
  const n = ownedCount(s, def.id, target.layer);
  if (n === 0) return null;

  const rates = ratesFor(s, c);
  const flows = stageFlows(s, c);
  const eff = collectEffects(s, c);
  const lines: InfoLine[] = [];
  let bottleneck: string | null = null;
  const stageName = t(`stage.${def.stage}`);

  if (LINE_STAGES.includes(def.stage)) {
    const layer = flows.layers.get(target.layer);
    const f = layer?.[def.stage as "mine" | "transport" | "smelt"];
    if (f) lines.push({ text: flowText("info.flow", f) });
    const line = rates.lines.find((l) => l.layer === target.layer);
    if (line?.alsoLimits && (line.bottleneck === def.stage || line.alsoLimits === def.stage)) {
      // 採掘と運搬がちょうど同じだけ詰まっている：片方だけ増やしても増えない
      const other = line.bottleneck === def.stage ? line.alsoLimits : line.bottleneck!;
      bottleneck = t("info.bottleneck.both", { stage: stageName, other: t(`stage.${other}`) });
    } else if (line?.bottleneck === def.stage) {
      bottleneck = t("info.bottleneck", { stage: stageName });
    }
    if (def.stage === "smelt" && line?.smeltShort && line.ingot > 0) {
      lines.push({ text: t("info.smeltShort"), tone: "warn" });
    }
  } else if (def.stage === "ship") {
    lines.push({ text: flowText("info.flow.ship", flows.ship) });
    if (rates.lines.some((l) => l.bottleneck === "ship")) {
      bottleneck = t("info.bottleneck.ship", { stage: stageName });
    }
  } else if (def.stage === "dig") {
    lines.push({ text: t("info.dig", { rate: digRate(rates.digMetersPerSec) }) });
  } else if (def.stage === "power") {
    lines.push({
      text: t("info.power.gen", { gen: formatJa(rates.powerGen), use: formatJa(rates.powerUse) }),
    });
  } else if (def.stage === "process") {
    // 鉱石処理の段：その層のこの段の能力と、実際に処理している量。材料が足りなければその割合
    const proc = rates.lines.find((l) => l.layer === target.layer)?.process;
    const st = proc?.stages.find((x) => x.machine === def.id);
    if (st) {
      lines.push({ text: flowText("info.flow", { capacity: st.capacity, flow: st.flow }) });
      const short = processShortTexts(c, { ...proc!, stages: [st] });
      for (const text of short) lines.push({ text, tone: "warn" });
    }
  } else if (def.stage === "material") {
    // 材料：全層の合計で、作る量と使う量
    const m = rates.materials.find((x) => x.producer === def.id);
    if (m) {
      lines.push({ text: flowText("info.flow.material", { capacity: m.supply, flow: m.used }) });
    }
  }

  if (def.homeLayer !== undefined) {
    const home = c.layers.find((l) => l.id === def.homeLayer);
    const layer = home ? t(home.nameKey) : def.homeLayer;
    lines.push({ text: t("ui.home.why", { layer, why: t(`machine.${def.id}.home`) }) });
  }

  // 層の設定（オーバークロック・モジュール）：効いていればその名前と、電力・生産の倍率（rates と同じ）
  const lm = affectedBySettings(def) ? activeLayerMuls(s, c).get(target.layer) : undefined;
  if (lm) {
    const set = settingOf(s, target.layer);
    const names = [
      ...(set.overclock ? [t("ui.layer.overclock")] : []),
      ...set.modules.map((k) => t(`module.${k}.name`)),
    ];
    lines.push({ text: t("info.layerSet", { list: names.join("・") }) });
  }
  const powMul = lm && def.powerUse > 0 ? lm.power : 1;

  if (def.stage !== "power") {
    if (def.powerUse > 0) {
      const each = def.powerUse * mult(eff, { kind: "powerUse" }) * powMul;
      // まとめた機械は電力が少ない（ティア1の何台分の電力か）
      const [t1, t2, t3] = tierCountsAt(s, def.id, target.layer);
      const units = t1 + t2 * tierPower(2) + t3 * tierPower(3);
      lines.push({
        text: t("info.power.use", { total: formatJa(each * units), each: formatJa(each) }),
      });
      if (rates.powerEfficiency < 1) {
        lines.push({
          text: t("info.power.short", { pct: Math.floor(rates.powerEfficiency * 100) }),
          tone: "warn",
        });
      }
    } else {
      lines.push({ text: t("info.power.none") });
    }
  }

  // 倍率の内訳と合計（rates が使う倍率と同じ：core/live の breakdownOf）、いま出している量
  const tier = target.tier === 2 || target.tier === 3 ? target.tier : 1;
  const b = machineBreakdown(s, c, def.id, target.layer, tier);
  const breakdown = (b?.parts ?? []).map((p) =>
    t("info.part", {
      name: t(p.key === "tier" ? `info.part.tier.${tier}` : `info.part.${p.key}`),
      mul: mulText(p.mul),
    }),
  );
  const now = machineNow(s, c, def.id, target.layer, rates);
  let live: string | null = null;
  if (now !== null) {
    if (def.stage === "dig") live = t("info.live.dig", { rate: digRate(now) });
    else if (def.stage === "power") live = t("info.live.power", { rate: formatJa(now) });
    else live = t("info.live", { rate: formatJa(now) });
  }

  return {
    name: t(def.nameKey),
    desc: t(def.descKey),
    place: placeName(target.layer, c),
    stage: t("info.stage", { stage: stageName }),
    role: t(`info.role.${def.stage}`),
    count: t(countKey(target.layer), { n }),
    tier: target.tier === 2 || target.tier === 3 ? t(`ui.tier.${target.tier}`) : null,
    lines,
    bottleneck,
    breakdown,
    total: b ? t("info.total", { mul: mulText(b.total) }) : null,
    live,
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
