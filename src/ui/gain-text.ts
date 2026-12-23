// 買うと何が増えるか（増えないならそのわけ）と、いつ買えるかの文字。ショップの行や層の設定に付ける
// （純粋。DOM に触らない）。
import { t } from "../content";
import type { Content } from "../content";
import { formatCount, formatJa } from "../core/numbers";
import type { GainReason, PurchaseGain } from "../core/purchase-gain";
import { rateUnit, type RateUnit } from "./rate-unit";
import { nameOf } from "./text";

/** 「あと◯」を出すのはこの時間まで（これより長いのは、待っても買えないのと同じ）。 */
const WAIT_MAX_SEC = 1000 * 3600;

/** 行の小さな2行目（買うと何が増えるか、増えないならそのわけ）。 */
export interface RowEffect {
  text: string;
  /** up：お金が増える、down：減る、info：深さ・電力、flat：増えない（わけ）。 */
  tone: "up" | "down" | "info" | "flat";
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

function reasonText(r: GainReason, c: Content): string {
  if (r.kind === "bottleneck" || r.kind === "together") {
    const stage = t(`stage.${r.stage}`);
    if (r.layer === undefined) return t(`ui.gain.why.${r.kind}`, { stage });
    return t(`ui.gain.why.${r.kind}At`, { layer: nameOf(c.layers, r.layer), stage });
  }
  if (r.kind === "processBefore") {
    return t("ui.gain.why.processBefore", { name: nameOf(c.machines, r.machine) });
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
