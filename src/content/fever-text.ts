// 鉱脈フィーバーの文言（つかまえたときの一言・効果中の札）。
import type { ActiveSpecial, FeverOutcome } from "../core/types";
import { t } from "./strings";

/** 倍率を小数1桁までで（×2.3、×20）。 */
export function feverMul(m: number): number {
  return Number(m.toFixed(1));
}

/** つかまえたときに浮かべる一言。 */
export function feverClaimText(o: FeverOutcome): string {
  if (o.kind !== "special") return t(`fever.${o.kind}`);
  return t("fever.special", { stage: t(`stage.${o.stage}`), count: o.count, mul: feverMul(o.mul) });
}

/** 効果中の工程スペシャルの札の名前。 */
export function specialChipText(sp: ActiveSpecial): string {
  return t("fever.special.chip", { stage: t(`stage.${sp.stage}`), mul: feverMul(sp.mul) });
}
