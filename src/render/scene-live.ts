// いまの数字（Ruling AY）：工程の見出しの下の「12/秒 ×1.5」と稼働率の棒、ボトルネックの印、
// 電力の「使う量/作る量」、層の名前の横の稼ぎ。文字は層ごとに一度だけ作り、数字が変わったとき
// （レートが変わったとき）だけ書き換える。毎フレームは何もしない。
import { Container, Graphics, type Text } from "pixi.js";
import { t } from "../content/strings";
import type { LayerLive, PowerLive } from "../core/live";
import type { LineStage } from "../core/rates";
import { layerEarnText, lineMarks, powerLiveText, stageLiveText } from "./scene-logic";
import { label } from "./scene-terrain";
import { ZONES, type LayerStage } from "./world";

/**
 * 見出しの下の数字の行と、稼働率の棒の行の、層の上端からの位置（見出しの下〜機械の絵の上端 88 の空き）。
 * 棒の行は、ボトルネック・電力の効率のときだけ、棒を左半分にして右半分に「ボトルネック」「効率 45%」を置く
 * （見出しの行の矢印と重ならないように）。
 */
const LIVE_Y = 65;
const BAR_Y = 79;
const BAR_H = 4;
/** 棒の幅：区画の幅からこれだけ引く（電力の区画は狭いので小さく）。 */
const BAR_INSET: Record<LayerStage, number> = { mine: 40, transport: 40, smelt: 40, power: 16 };
/** 棒の行の、区画の中心と印の文字の隙間。 */
const FLAG_GAP = 3;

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
  /** 出荷がボトルネック（出荷所が無い・足りない）：縦穴の脇の「↑出荷へ」の上に。 */
  private ship: Text;
  private bars = new Graphics();
  /** 最後に描いた数字（同じなら棒も描き直さない）。 */
  private drawn: { l: LayerLive; p: PowerLive } | null = null;

  /** top：層の上端。name：層の名前のラベル（稼ぎはその右に置く）。 */
  constructor(
    private top: number,
    private name: Text,
  ) {
    const y = top + LIVE_Y;
    const slot = (st: LayerStage, color: number, sideKey: string): Slot => {
      const text = label("", 12, color);
      text.anchor.set(0.5);
      text.position.set(center(st), y);
      const side = label(t(sideKey), 10, LIVE_WARN);
      side.anchor.set(0, 0.5);
      side.position.set(center(st) + FLAG_GAP, top + BAR_Y + BAR_H / 2);
      side.visible = false;
      this.view.addChild(text, side);
      return { text, side };
    };
    this.view.addChild(this.bars);
    this.stages = {
      mine: slot("mine", LIVE_COLOR, "map.stage.bottleneck"),
      transport: slot("transport", LIVE_COLOR, "map.stage.bottleneck"),
      smelt: slot("smelt", LIVE_COLOR, "map.stage.bottleneck"),
    };
    this.power = slot("power", LIVE_POWER, "map.power.short");
    this.earn = label("", 13, EARN_COLOR);
    this.earn.anchor.set(0, 0);
    const toShip = lineMarks(top).toShip;
    this.ship = label(t("map.stage.bottleneck"), 10, LIVE_WARN);
    this.ship.anchor.set(0.5);
    this.ship.position.set(Math.round(toShip.x), Math.round(toShip.y - 20));
    this.ship.visible = false;
    this.view.addChild(this.earn, this.ship);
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
    const bar = (st: LayerStage, util: number, color: number, flagged: boolean) => {
      const full = ZONES[st].x1 - ZONES[st].x0 - BAR_INSET[st];
      const x = Math.round(center(st) - full / 2);
      // 印の文字があるときは、棒は区画の中心の手前まで
      const w = flagged ? Math.round(center(st) - FLAG_GAP - 2 - x) : full;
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
      bar(st, v.util, v.bottleneck ? LIVE_WARN : BAR_FILL, v.bottleneck);
    }
    const hasPower = p.gen > 0 || p.use > 0;
    const pw = powerLiveText(p);
    this.power.text.visible = hasPower;
    this.power.side.visible = hasPower && pw.short !== null;
    if (hasPower) {
      setText(this.power.text, pw.text);
      if (pw.short) setText(this.power.side, pw.short);
      setFill(this.power.text, pw.short ? LIVE_WARN : LIVE_POWER);
      bar("power", p.util, pw.short ? LIVE_WARN : BAR_POWER, pw.short !== null);
    }
    this.ship.visible = l.shipBottleneck;
    // 稼ぎの無い層（発電機だけ・出荷所が無い）は「+0/秒」を出さない
    this.earn.visible = l.money > 0;
    if (this.earn.visible) setText(this.earn, layerEarnText(l));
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
