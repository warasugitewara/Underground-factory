// はじめての遊び方の案内（「次にやること」）。止めない・強制しない：状態を見て、次の一行を決めるだけ。
import type { Content } from "../content";
import { countOf } from "./machine-index";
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

const owns = (s: GameState, type: string) => countOf(s, type) > 0;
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
export const GUIDE_END = "closing";
/** 締めの一行も消えた（もう何も出さない）。 */
export const GUIDE_FINISHED = "done";
/** 締めの一行を出しておく時間。 */
export const GUIDE_CLOSING_MS = 8_000;

const FIRST = GUIDE_STEPS[0]!.id;
const LAST = GUIDE_STEPS.length; // 締めの一行の位置
const FINISHED_AT = LAST + 1;

export function newGuide(): GuideState {
  return { step: FIRST, hidden: false, closeAt: 0 };
}

/**
 * 段の id を並びの位置に直す（締め＝段の数、終わり＝段の数＋1）。知らない id（あとの版で足した段など）は
 * 最初から：読み込みや次の更新で、済んだ段は黙って飛ばされる。
 */
function position(step: string): number {
  if (step === GUIDE_FINISHED) return FINISHED_AT;
  if (step === GUIDE_END) return LAST;
  const i = GUIDE_STEPS.findIndex((x) => x.id === step);
  return i < 0 ? 0 : i;
}
function idAt(pos: number): string {
  if (pos >= FINISHED_AT) return GUIDE_FINISHED;
  if (pos >= LAST) return GUIDE_END;
  return GUIDE_STEPS[Math.max(0, pos)]!.id;
}

/**
 * セーブの欄を読む。公開前の版は段を添字（数）で書いていたので id に直す。形が違えば最初から。
 */
export function guideFromSave(raw: unknown): GuideState {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return newGuide();
  const g = raw as Record<string, unknown>;
  const { step, hidden, closeAt } = g;
  if (typeof hidden !== "boolean" || typeof closeAt !== "number" || !Number.isFinite(closeAt))
    return newGuide();
  if (typeof step === "string" && step !== "") return { step, hidden, closeAt };
  if (typeof step === "number" && Number.isInteger(step) && step >= 0)
    return { step: idAt(step), hidden, closeAt };
  return newGuide();
}

/** 済んだ段を飛ばして進める（戻らない）。進んだら true。 */
function skipDone(s: GameState, c: Content): boolean {
  const g = s.guide;
  const from = position(g.step);
  let pos = from;
  while (pos < LAST && GUIDE_STEPS[pos]!.done(s, c)) pos++;
  if (pos === from) return false;
  g.step = idAt(pos);
  return true;
}

/**
 * 遊んでいるあいだ（クリック・買い物・ティックのあと）。最後の段が済んだら締めの一行を出し、
 * しばらくして消す。変わったら true。
 */
export function updateGuide(s: GameState, c: Content): boolean {
  const g = s.guide;
  if (g.step === GUIDE_FINISHED) return false;
  let changed = false;
  if (g.step !== GUIDE_END && skipDone(s, c)) {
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
 * 移転したことのあるセーブも何も出さない（移転は数字の記録と猫を残すので、機械が無くても初心者ではない。
 * 案内より前のセーブを移転のあとで取っていても同じ）。
 */
export function settleGuide(s: GameState, c: Content): void {
  if (s.stats.relocations > 0 || s.blueprints.total > 0) {
    finishGuide(s);
    return;
  }
  skipDone(s, c);
  if (position(s.guide.step) >= LAST) finishGuide(s);
}

/** ×で隠す。締めの一行なら、そのまま終わりにする。 */
export function hideGuide(s: GameState): void {
  s.guide.hidden = true;
  if (position(s.guide.step) >= LAST) finishGuide(s);
}

/** 「ガイドを表示」で出し直す。 */
export function showGuide(s: GameState): void {
  s.guide.hidden = false;
}

/** もう案内が無い（「ガイドを表示」を出しても意味がない）。 */
export const guideFinished = (s: GameState): boolean => s.guide.step === GUIDE_FINISHED;

export function finishGuide(s: GameState): void {
  s.guide.step = GUIDE_FINISHED;
}

export type GuideLine =
  | { kind: "step"; index: number; total: number; id: string }
  | { kind: "closing" };

/** いま出す一行（隠している・終わったなら null）。 */
export function guideLine(s: GameState): GuideLine | null {
  const g = s.guide;
  const pos = position(g.step);
  if (g.hidden || pos >= FINISHED_AT) return null;
  if (pos >= LAST) return { kind: "closing" };
  return { kind: "step", index: pos, total: GUIDE_STEPS.length, id: GUIDE_STEPS[pos]!.id };
}

/** 見返し用の一覧の1段：済んだ・いまの段・まだ。 */
export interface GuideReviewStep {
  index: number;
  id: string;
  state: "done" | "current" | "todo";
}

/**
 * 「その他」から見返す案内の全段（試遊の声：途中で消えたり、閉じたら見返せない）。隠していても、
 * 終わっていても出す。済んだかはゲームの状態で決める（段の位置より先に済ませた段も済み）。
 */
export function guideReview(s: GameState, c: Content): GuideReviewStep[] {
  const pos = position(s.guide.step);
  return GUIDE_STEPS.map((st, index) => ({
    index,
    id: st.id,
    state: index < pos || st.done(s, c) ? "done" : index === pos ? "current" : "todo",
  }));
}

/** いまの段の目印（無ければ none）。 */
export function guideTarget(s: GameState): GuideTarget {
  const line = guideLine(s);
  if (!line || line.kind !== "step") return { kind: "none" };
  return GUIDE_STEPS[line.index]!.target;
}
