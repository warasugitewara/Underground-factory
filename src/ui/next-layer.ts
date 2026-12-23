// 次の層までの時間の文字：上のバーの「あと◯分」（Ruling AY 7）と、掘る速さが増える行の
// 「あと30分→20分」（純粋。DOM に触らない）。
import { t } from "../content";
import type { Content, LayerDef } from "../content";
import { waitTime, type RowEffect } from "./gain-text";

/** 深さ depth の次の層（いちばん深い層まで来ていれば無い）。 */
const nextLayer = (depth: number, c: Content): LayerDef | undefined =>
  c.layers.find((l) => l.startDepth > depth);

/**
 * 深さ depth から次の層の始まりまで、掘削機の速さ metersPerSec（rates.digMetersPerSec：フィーバー込み）で
 * かかる時間。いまの層の中は硬さが同じなので、残りの m ÷ m/秒。速さ 0 なら「掘削機で進む」。
 * いちばん深い層まで来ていれば null（出さない）。
 */
export function nextLayerText(depth: number, c: Content, metersPerSec: number): string | null {
  const next = nextLayer(depth, c);
  if (!next) return null;
  const name = t(next.nameKey);
  if (!(metersPerSec > 0) || !Number.isFinite(metersPerSec))
    return t("ui.nextLayer.none", { name });
  return t("ui.nextLayer", { name, time: waitTime((next.startDepth - depth) / metersPerSec) });
}

/**
 * 掘る速さが gainMeters（m/秒）増えると、次の層までの時間がどう縮むか「金鉱層まで あと30分→20分」。
 * いまの速さ metersPerSec が 0 なら「あと20分」だけ。最後の層より下・増えない・前後が同じ文字なら undefined。
 * 時間なので、速さの単位（/秒・/時）では変わらない。
 */
export function digSaveEffect(
  depth: number,
  c: Content,
  metersPerSec: number,
  gainMeters: number,
): RowEffect | undefined {
  const next = nextLayer(depth, c);
  if (!next || !(gainMeters > 0)) return undefined;
  const name = t(next.nameKey);
  const left = next.startDepth - depth;
  const after = waitTime(left / ((metersPerSec > 0 ? metersPerSec : 0) + gainMeters));
  if (!(metersPerSec > 0))
    return { text: t("ui.gain.dig.saveFirst", { name, after }), tone: "info" };
  const before = waitTime(left / metersPerSec);
  if (before === after) return undefined;
  return { text: t("ui.gain.dig.save", { name, before, after }), tone: "info" };
}
