// いまの数字（Ruling AY）：工程の見出しの下の「12/秒 ×1.5」と稼働率の棒、ボトルネックの印、
// 電力の「使う量/作る量」、層の名前の横の稼ぎ。文字は層ごとに一度だけ作り、数字が変わったとき
// （レートが変わったとき）だけ書き換える。毎フレームは何もしない。
import { Container, Graphics, type Text } from "pixi.js";
import { t } from "../content/strings";
import type { LayerLive, PowerLive } from "../core/live";
import type { LineStage } from "../core/rates";
import { layerEarnText, powerLiveText, stageLiveText } from "./scene-logic";
import { label } from "./scene-terrain";
import { HEADER_Y, ZONES, type LayerStage } from "./world";

/** 見出しの下の数字の行と、稼働率の棒の、層の上端からの位置（機械の絵の上の空き：72〜88）。 */
const LIVE_Y = 67;
const BAR_Y = 76;
const BAR_H = 4;
/** 棒の幅：区画の幅からこれだけ引く。 */
const BAR_INSET = 40;
/** 見出しの文字（2 文字）の中心から、横の印までの隙間。 */
const SIDE_DX = 18;

export const LIVE_COLOR = 0xffd98a;
export const LIVE_POWER = 0x8fe3dc;
/** 足りない・詰まっているときの色（HUD の --warn）。 */
export const LIVE_WARN = 0xff8a65;
const BAR_TRACK = 0x120e09;
const BAR_FILL = 0xf2a33a;
const BAR_POWER = 0x4cc9c0;
const EARN_COLOR = 0xffd08a;

const LINE: readonly LineStage[] = ["mine", "transport", "smelt"];

interface Slot {
  text: Text;
  side: Text;
}

const center = (st: LayerStage) => (ZONES[st].x0 + ZONES[st].x1) / 2;

function setText(tx: Text, text: string): void {
  if (tx.text !== text) tx.text = text;
}
function setFill(tx: Text, fill: number): void {
  if (tx.style.fill !== fill) tx.style.fill = fill;
}

/** 1 つの層のいまの数字。 */
export class LayerLiveView {
  readonly view = new Container();
  private stages: Record<LineStage, Slot>;
  private power: Slot;
  private earn: Text;
  private bars = new Graphics();
  /** 最後に描いた数字（同じなら棒も描き直さない）。 */
  private drawn: { l: LayerLive; p: PowerLive } | null = null;

  /** top：層の上端。name：層の名前のラベル（稼ぎはその右に置く）。 */
  constructor(
    private top: number,
    private name: Text,
  ) {
    const y = top + LIVE_Y;
    const hy = top + HEADER_Y;
    const slot = (st: LayerStage, color: number, sideLeft: boolean, sideKey: string): Slot => {
      const text = label("", 12, color);
      text.anchor.set(0.5);
      text.position.set(center(st), y);
      const side = label(t(sideKey), 10, LIVE_WARN);
      side.anchor.set(sideLeft ? 1 : 0, 0.5);
      side.position.set(center(st) + (sideLeft ? -SIDE_DX : SIDE_DX), hy);
      side.visible = false;
      this.view.addChild(text, side);
      return { text, side };
    };
    this.view.addChild(this.bars);
    this.stages = {
      mine: slot("mine", LIVE_COLOR, false, "map.stage.bottleneck"),
      transport: slot("transport", LIVE_COLOR, false, "map.stage.bottleneck"),
      smelt: slot("smelt", LIVE_COLOR, false, "map.stage.bottleneck"),
    };
    // 電力の区画は狭く右端が広間の端なので、「不足」は見出しの左
    this.power = slot("power", LIVE_POWER, true, "map.power.short");
    this.earn = label("", 13, EARN_COLOR);
    this.earn.anchor.set(0, 0);
    this.view.addChild(this.earn);
    this.view.visible = false;
  }

  /** 層のいまの数字（機械の無い層は undefined：何も出さない）。 */
  set(l: LayerLive | undefined, p: PowerLive): void {
    if (!l) {
      this.view.visible = false;
      this.drawn = null;
      return;
    }
    this.view.visible = true;
    if (this.drawn && this.drawn.l === l && this.drawn.p === p) return;
    this.drawn = { l, p };
    const g = this.bars.clear();
    const bar = (st: LayerStage, util: number, color: number) => {
      const w = ZONES[st].x1 - ZONES[st].x0 - BAR_INSET;
      const x = Math.round(center(st) - w / 2);
      const y = this.top + BAR_Y;
      g.rect(x - 2, y - 2, w + 4, BAR_H + 4).fill(BAR_TRACK);
      const f = Math.round(w * Math.min(1, Math.max(0, util)));
      if (f > 0) g.rect(x, y, f, BAR_H).fill(color);
    };
    for (const st of LINE) {
      const s = this.stages[st];
      const v = l.stages[st];
      s.text.visible = !!v;
      s.side.visible = !!v?.bottleneck;
      if (!v) continue;
      setText(s.text, stageLiveText(v));
      setFill(s.text, v.bottleneck ? LIVE_WARN : LIVE_COLOR);
      bar(st, v.util, v.bottleneck ? LIVE_WARN : BAR_FILL);
    }
    const hasPower = p.gen > 0 || p.use > 0;
    const pw = powerLiveText(p);
    this.power.text.visible = hasPower;
    this.power.side.visible = hasPower && pw.short !== null;
    if (hasPower) {
      setText(this.power.text, pw.text);
      if (pw.short) setText(this.power.side, pw.short);
      setFill(this.power.text, pw.short ? LIVE_WARN : LIVE_POWER);
      bar("power", p.util, pw.short ? LIVE_WARN : BAR_POWER);
    }
    setText(this.earn, layerEarnText(l));
    this.earn.position.set(Math.round(this.name.x + this.name.width + 10), this.name.y + 1);
  }

  /** 通しテスト用：採掘の数字の行（出していなければ null）。 */
  mineText(): string | null {
    const s = this.stages.mine;
    return this.view.visible && s.text.visible ? s.text.text : null;
  }

  destroy(): void {
    this.view.destroy({ children: true });
  }
}
