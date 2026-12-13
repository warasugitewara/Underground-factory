// 上のバーの「次の層まで あと◯分」（Ruling AY 7。純粋。DOM に触らない）。
import { t } from "../content";
import type { Content } from "../content";
import { waitTime } from "./shop-rows";

/**
 * 深さ depth から次の層の始まりまで、掘削機の速さ metersPerSec（rates.digMetersPerSec：フィーバー込み）で
 * かかる時間。いまの層の中は硬さが同じなので、残りの m ÷ m/秒。速さ 0 なら「掘削機で進む」。
 * いちばん深い層まで来ていれば null（出さない）。
 */
export function nextLayerText(depth: number, c: Content, metersPerSec: number): string | null {
  const next = c.layers.find((l) => l.startDepth > depth);
  if (!next) return null;
  const name = t(next.nameKey);
  if (!(metersPerSec > 0) || !Number.isFinite(metersPerSec))
    return t("ui.nextLayer.none", { name });
  return t("ui.nextLayer", { name, time: waitTime((next.startDepth - depth) / metersPerSec) });
}
