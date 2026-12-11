import type { Stage } from "../content/types";
import type { GameState } from "./types";

/** 工程スペシャルになれる工程（機械の工程。猫は入れない）。 */
export const SPECIAL_STAGES: readonly Stage[] = [
  "mine",
  "transport",
  "smelt",
  "ship",
  "power",
  "dig",
];

/**
 * いま効いている、時間つきのフィーバーの種類の数（鉱脈フィーバー・ドリルラッシュ・工程スペシャルは工程ごと）。
 * 2つ以上ならコンボ。実績の判定からも呼ぶので、型のほかは何も読み込まない。
 */
export function comboCount(s: GameState): number {
  const kinds = new Set<string>();
  for (const f of s.fever.active) {
    if (f.endsAt > s.now && f.kind !== "lucky") kinds.add(f.kind);
  }
  for (const sp of s.fever.specials) {
    if (sp.endsAt > s.now) kinds.add(`special:${sp.stage}`);
  }
  return kinds.size;
}
