// はじめての遊び方の案内（「次にやること」）。止めない・強制しない：状態を見て、次の一行を決めるだけ。
import type { Content } from "../content";
import type { GameState, GuideState } from "./types";

/** 案内を出す目印：ショップの機械の行、猫の「餌をあげる」、マップの掘削面。 */
export type GuideTarget =
  | { kind: "machine"; id: string }
  | { kind: "feed" }
  | { kind: "dig" }
  | { kind: "none" };

export interface GuideStep {
  id: string;
  /** 済んだか（ゲームの状態で決める。クリックの回数ではない）。 */
  done(s: GameState, c: Content): boolean;
  target: GuideTarget;
}

const owns = (s: GameState, type: string) => s.machines.some((m) => m.type === type);
/** 2 番目の層（岩盤）の始まりの深さ。 */
export const secondLayerDepth = (c: Content): number => c.layers[1]?.startDepth ?? 0;

/**
 * 新しいゲーム（機械なし・出荷所なし）から順に。精錬炉は岩盤で解放されるので、岩盤に着いたあと。
 */
export const GUIDE_STEPS: readonly GuideStep[] = [
  { id: "dig", done: (s) => s.stats.clicks > 0, target: { kind: "dig" } },
  { id: "drill", done: (s) => owns(s, "drill"), target: { kind: "machine", id: "drill" } },
  { id: "belt", done: (s) => owns(s, "belt"), target: { kind: "machine", id: "belt" } },
  {
    id: "depot",
    done: (s) => owns(s, "ship-depot"),
    target: { kind: "machine", id: "ship-depot" },
  },
  { id: "feed", done: (s) => s.cat.lastFedAt > 0, target: { kind: "feed" } },
  { id: "digger", done: (s) => owns(s, "digger"), target: { kind: "machine", id: "digger" } },
  {
    id: "bedrock",
    done: (s, c) => s.depth >= secondLayerDepth(c),
    target: { kind: "none" },
  },
  { id: "smelter", done: (s) => owns(s, "smelter"), target: { kind: "machine", id: "smelter" } },
];

/** すべて済んだ：締めの一行を出している。 */
export const GUIDE_END = GUIDE_STEPS.length;
/** 締めの一行も消えた（もう何も出さない）。 */
export const GUIDE_FINISHED = GUIDE_END + 1;
/** 締めの一行を出しておく時間。 */
export const GUIDE_CLOSING_MS = 8_000;

export function newGuide(): GuideState {
  return { step: 0, hidden: false, closeAt: 0 };
}

/** 済んだ段を飛ばして進める（戻らない）。進んだら true。 */
function skipDone(s: GameState, c: Content): boolean {
  const g = s.guide;
  let moved = false;
  while (g.step < GUIDE_END && GUIDE_STEPS[g.step]!.done(s, c)) {
    g.step++;
    moved = true;
  }
  return moved;
}

/**
 * 遊んでいるあいだ（クリック・買い物・ティックのあと）。最後の段が済んだら締めの一行を出し、
 * しばらくして消す。変わったら true。
 */
export function updateGuide(s: GameState, c: Content): boolean {
  const g = s.guide;
  if (g.step >= GUIDE_FINISHED) return false;
  let changed = false;
  if (g.step < GUIDE_END && skipDone(s, c)) {
    changed = true;
    if (g.step === GUIDE_END) g.closeAt = s.now + GUIDE_CLOSING_MS;
  }
  if (g.step === GUIDE_END && s.now >= g.closeAt) {
    g.step = GUIDE_FINISHED;
    changed = true;
  }
  return changed;
}

/**
 * 読み込んだとき：済んだ段は黙って済ませる。ぜんぶ済んでいたセーブ（締めの途中も）は何も出さない。
 */
export function settleGuide(s: GameState, c: Content): void {
  skipDone(s, c);
  if (s.guide.step >= GUIDE_END) s.guide.step = GUIDE_FINISHED;
}

/** ×で隠す。締めの一行なら、そのまま終わりにする。 */
export function hideGuide(s: GameState): void {
  s.guide.hidden = true;
  if (s.guide.step >= GUIDE_END) s.guide.step = GUIDE_FINISHED;
}

/** 「ガイドを表示」で出し直す。 */
export function showGuide(s: GameState): void {
  s.guide.hidden = false;
}

/** もう案内が無い（「ガイドを表示」を出しても意味がない）。 */
export const guideFinished = (s: GameState): boolean => s.guide.step >= GUIDE_FINISHED;

export function finishGuide(s: GameState): void {
  s.guide.step = GUIDE_FINISHED;
}

export type GuideLine =
  | { kind: "step"; index: number; total: number; id: string }
  | { kind: "closing" };

/** いま出す一行（隠している・終わったなら null）。 */
export function guideLine(s: GameState): GuideLine | null {
  const g = s.guide;
  if (g.hidden || g.step >= GUIDE_FINISHED) return null;
  if (g.step >= GUIDE_END) return { kind: "closing" };
  const step = GUIDE_STEPS[g.step]!;
  return { kind: "step", index: g.step, total: GUIDE_STEPS.length, id: step.id };
}

/** いまの段の目印（無ければ none）。 */
export function guideTarget(s: GameState): GuideTarget {
  const line = guideLine(s);
  if (!line || line.kind !== "step") return { kind: "none" };
  return GUIDE_STEPS[line.index]!.target;
}
