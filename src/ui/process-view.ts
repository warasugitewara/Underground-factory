// 鉱石処理の表示：「機械」タブの一行と、材料が足りない段の文（機械の説明カードにも出す）。純粋（DOM に触らない）。
import { byId, t } from "../content";
import type { Content } from "../content";
import { ORE_LAB_ID } from "../content/process";
import type { ProcessStageFlow } from "../core/process";
import { ratesFor } from "../core/rates";
import type { GameState } from "../core/types";
import { nameOf } from "./text";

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

/** 鉱石処理の段 stages で、材料が足りずに止まっている分の文（「洗浄機：水が足りず 50%」）。 */
export function processShortTexts(c: Content, stages: readonly ProcessStageFlow[]): string[] {
  const out: string[] = [];
  for (const st of stages) {
    if (!st.material || !(st.demand > 0) || st.supplied >= 1) continue;
    out.push(
      t("ui.process.short", {
        stage: nameOf(c.machines, st.machine),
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
  if (!byId(c.layers, layer)) return null;
  const proc = ratesFor(s, c).lines.find((l) => l.layer === layer)?.process;
  return {
    layer,
    text: t("ui.process.line", { mul: mulOneDecimal(proc?.mul ?? 1) }),
    short: processShortTexts(c, proc?.stages ?? []),
  };
}
