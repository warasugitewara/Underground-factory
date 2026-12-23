// はじめての一掘りの案内（「ここをクリック！」）。画面座標で、掘削面の上に付いていく。一度掘ると消える。
import type { Text } from "pixi.js";
import { t } from "../content/strings";
import { digHint, digHintAlpha } from "./scene-logic";
import { label } from "./scene-terrain";

/** 掘削面と、画面の端からの余白（画面 px）。 */
const MARGIN = 8;

export class DigHintView {
  readonly view: Text = label("", 18, 0xffd98a);
  /** いまの案内（もう出すことが無ければ null）。 */
  text: string | null = null;

  constructor() {
    this.view.anchor.set(0.5, 1);
    this.view.visible = false;
  }

  /** coarse：タッチ操作の端末か。faceTop：掘削面の上端の中央（画面座標）。viewW：画面の幅。 */
  update(
    clicks: number,
    coarse: boolean,
    faceTop: { x: number; y: number },
    viewW: number,
    time: number,
  ): void {
    const v = this.view;
    const key = digHint(clicks, coarse);
    const text = key && t(key);
    if (text !== this.text) {
      this.text = text;
      if (text) v.text = text;
    }
    // 掘削面が画面の上へ外れたら出さない（下へ外れたときは案内も一緒に画面外）
    v.visible = !!text && faceTop.y - MARGIN >= v.height;
    if (!v.visible) return;
    const half = v.width / 2 + MARGIN;
    v.position.set(
      Math.round(Math.max(half, Math.min(viewW - half, faceTop.x))),
      Math.round(faceTop.y - MARGIN),
    );
    v.alpha = digHintAlpha(time);
  }
}
