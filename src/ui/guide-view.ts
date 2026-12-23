// はじめての遊び方の案内（「次にやること」の帯と、見返す一覧）の文言と、帯の置き場所。純粋（DOM に触らない）。
import { t } from "../content";
import type { Content } from "../content";
import {
  GUIDE_STEPS,
  guideLine,
  guideReview,
  guideTarget,
  secondLayerDepth,
  type GuideLine,
  type GuideReviewStep,
  type GuideTarget,
} from "../core/guide";
import type { GameState } from "../core/types";
import { worldFrame, type Rect } from "../render/world";

/** 案内の一行と、それが指すもの（押すボタンなどに目印を付ける）。 */
export interface GuideView {
  line: GuideLine;
  target: GuideTarget;
}

/** 案内の、いま出す一行と目印（隠している・終わったなら null）。 */
export function guideView(s: GameState): GuideView | null {
  const line = guideLine(s);
  return line ? { line, target: guideTarget(s) } : null;
}

/** 見返す案内の一覧の1行（「その他」→「遊び方のガイドを見る」）。 */
export interface GuideReviewRow {
  id: string;
  /** 「1/8」 */
  n: string;
  text: string;
  state: GuideReviewStep["state"];
}

/** 案内の全段を、上の帯と同じ文言で（隠していても、終わっていても）。 */
export function guideReviewRows(s: GameState, c: Content, mobile: boolean): GuideReviewRow[] {
  const total = GUIDE_STEPS.length;
  return guideReview(s, c).map((r) => ({
    id: r.id,
    n: `${r.index + 1}/${total}`,
    text: guideText({ kind: "step", index: r.index, total, id: r.id }, mobile, c).text,
    state: r.state,
  }));
}

/** 案内の一行の文言。label は「次にやること 2/8」（締めの一行には無い）。 */
export function guideText(
  line: GuideLine,
  mobile: boolean,
  c: Content,
): { label: string | null; text: string } {
  if (line.kind === "closing") return { label: null, text: t("ui.guide.closing") };
  return {
    label: t("ui.guide.label", { n: line.index + 1, total: line.total }),
    text: t(`ui.guide.step.${line.id}`, {
      verb: t(mobile ? "ui.guide.verb.tap" : "ui.guide.verb.click"),
      shop: t(mobile ? "ui.guide.shop.sheet" : "ui.guide.shop.side"),
      key: mobile ? "" : t("ui.guide.key.pc"),
      depth: secondLayerDepth(c),
    }),
  };
}

/** 地図のどこがどれだけの大きさで画面に見えているか（x・y は画面のまん中に来るワールドの点）。 */
export interface CameraInfo {
  x: number;
  y: number;
  zoom: number;
  viewW: number;
  viewH: number;
}

/** 掘削面の画面上の四角（マップの canvas 座標。HUD と同じ）。 */
export function faceOnScreen(s: GameState, c: Content, cam: CameraInfo): Rect {
  const f = worldFrame(s, c).digFace;
  return {
    x: (f.x - cam.x) * cam.zoom + cam.viewW / 2,
    y: (f.y - cam.y) * cam.zoom + cam.viewH / 2,
    w: f.w * cam.zoom,
    h: f.h * cam.zoom,
  };
}

/**
 * 案内の帯を掘削面に重ねないための縦のずらし（px）。box は帯のもとの場所、zone は掘削面とその上の
 * 掘る案内。重ならなければ 0、重なるなら掘削面のすぐ下へ（bottom より下にはみ出さないとき）。
 * どこにも入らなければ null（そのときだけ隠す）。以前は重なるたびに隠していたので、掘り進んだり
 * 地図を動かしたりすると、案内が途中で消えて見えた（試遊の声）。
 */
export function guideShift(box: Rect, zone: Rect, bottom: number, gap = 8): number | null {
  if (!overlaps(box, zone)) return 0;
  const below = zone.y + zone.h + gap - box.y;
  if (box.y + below + box.h <= bottom) return Math.round(below);
  return null;
}

/** 2 つの四角が重なるか（辺が触れるだけなら重ならない）。 */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
