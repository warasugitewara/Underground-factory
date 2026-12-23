import type { Tier } from "../core/tier";
import type { Stage } from "../content/types";
import type { ClickResult } from "../core/actions";
import type { Rates } from "../core/rates";
import type { FeverClaim, FeverViewHint, GameState } from "../core/types";
import type { Camera } from "./camera";
import type { Rect, WorldLayout } from "./world";

/** マップ上でカーソルを合わせた（タップした）機械。screen は画面（マップの canvas）座標。 */
export interface MachineHover {
  id: number;
  type: string;
  layer: string;
  /** まとめた機械のティア（2 = 改良型、3 = 上位型。ふつうの機械は 1）。 */
  tier: Tier;
  stage: Stage;
  screen: { x: number; y: number };
}

export interface MapView {
  /**
   * 1フレーム進めて描く（now は requestAnimationFrame の時刻 ms）。マップは自分のループを持たず、
   * main の1本のループから毎フレーム呼ばれる。
   */
  render(now: number): void;
  camera(): Camera;
  jumpToDepth(depth: number): void;
  jumpToFrontier(): void;
  zoomBy(f: number): void;
  onCameraChange(cb: (cam: Camera, view: { w: number; h: number }) => void): () => void;
  /**
   * いま画面に見えている、掘った範囲（鉱脈を出す場所の目安）。見えていなければ null。
   * cover は HUD に隠れている画面の端の幅（画面の px）。
   */
  viewHint(cover?: ScreenCover): FeverViewHint | null;
  /** 画面の右で HUD に隠れる幅（画面 px）。世界の右端をその手前まで動かせるようにする。 */
  setInsetRight(px: number): void;
  /**
   * 画面の上で HUD（お金の帯と効果チップ）に隠れる高さ（画面 px）。いちばん上まで動かしたとき、
   * 世界の上端（地上のやぐらの先）がその下に来るようにする。
   */
  setInsetTop(px: number): void;
  /** 地図の「数値」（いまの速さ・倍率・稼ぎ）を出すか。機械とベルトの動く速さはいつも本当の流れ。 */
  setNumbers(show: boolean): void;
  /** 機械の上にカーソルが来た／機械をタップした（null：離れた・ほかをタップ・マップを動かした）。 */
  onMachineHover(cb: (info: MachineHover | null) => void): () => void;
  /** 地上の猫小屋（家）を押した。家の中の画面を開く。 */
  onOpenHouse(cb: () => void): () => void;
  destroy(): void;
}

/** 画面の上下左右のうち、HUD に隠れている幅（画面の px）。 */
export interface ScreenCover {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** 見えている四角（世界座標）から、HUD に隠れている端を除く（純粋）。 */
export function uncovered(visible: Rect, cover: ScreenCover, zoom: number): Rect {
  const z = zoom > 0 ? zoom : 1;
  const x = visible.x + cover.left / z;
  const y = visible.y + cover.top / z;
  return {
    x,
    y,
    w: Math.max(0, visible.w - (cover.left + cover.right) / z),
    h: Math.max(0, visible.h - (cover.top + cover.bottom) / z),
  };
}

/** 最前線の岩とその上の部屋から、鉱脈の中心を離す幅（世界 px。光の輪の半径ほど）。 */
export const SPOT_CLEARANCE = 40;

/** 鉱脈の印が画面の端で切れないように、見えている範囲から内側へ寄せる幅（世界の px）。 */
export const HINT_INSET = 40;

/**
 * 見えている四角（世界座標）を、鉱脈の置き場所の目安に直す（純粋）。
 * 解放済みの層の、最前線より上だけを使う。u・v は層の四角の中の割合。
 */
export function feverViewHint(
  layout: WorldLayout,
  visible: Rect,
  inset = HINT_INSET,
): FeverViewHint | null {
  const x0 = visible.x + inset;
  const x1 = visible.x + visible.w - inset;
  const y0 = visible.y + inset;
  const y1 = Math.min(visible.y + visible.h - inset, layout.frontierY);
  const open = layout.layers.filter((l) => l.unlocked && l.rect.w > 0 && l.rect.h > 0);
  const first = open[0];
  if (!first || x1 <= x0 || y1 <= y0) return null;
  const { x, w } = first.rect;
  const u0 = Math.max(0, (x0 - x) / w);
  const u1 = Math.min(1, (x1 - x) / w);
  if (u1 <= u0) return null;
  const layers: FeverViewHint["layers"] = [];
  for (const l of open) {
    const top = Math.max(y0, l.rect.y);
    const bottom = Math.min(y1, l.rect.y + l.rect.h);
    if (bottom <= top) continue;
    layers.push({
      layer: l.id,
      v0: (top - l.rect.y) / l.rect.h,
      v1: (bottom - l.rect.y) / l.rect.h,
    });
  }
  if (layers.length === 0) return null;
  // 最前線の岩と掘削機の部屋には出さない（クリックが鉱脈に取られる・岩に隠れる）
  const avoid: NonNullable<FeverViewHint["avoid"]> = [];
  for (const box of [layout.digFace, layout.digChamber]) {
    if (box.w <= 0 || box.h <= 0) continue;
    const m = SPOT_CLEARANCE;
    for (const l of open) {
      const top = Math.max(box.y - m, l.rect.y);
      const bottom = Math.min(box.y + box.h + m, l.rect.y + l.rect.h);
      if (bottom <= top) continue;
      const entry = {
        layer: l.id,
        u0: Math.max(0, (box.x - m - l.rect.x) / l.rect.w),
        u1: Math.min(1, (box.x + box.w + m - l.rect.x) / l.rect.w),
        v0: (top - l.rect.y) / l.rect.h,
        v1: (bottom - l.rect.y) / l.rect.h,
      };
      // 岩と部屋は縦に並んでいるので、同じ層で横の範囲が同じなら 1 つにまとめる
      const same = avoid.find(
        (a) => a.layer === entry.layer && a.u0 === entry.u0 && a.u1 === entry.u1,
      );
      if (same) {
        same.v0 = Math.min(same.v0, entry.v0);
        same.v1 = Math.max(same.v1, entry.v1);
      } else avoid.push(entry);
    }
  }
  return avoid.length > 0 ? { u0, u1, layers, avoid } : { u0, u1, layers };
}

/** マップが使うゲームの部分（本物は core/game.ts の Game）。 */
export interface GameLike {
  state: GameState;
  rates(): Rates;
  /** 掘る。結果は on("click") にも届く（数字はそちらで出す）。 */
  click(): ClickResult;
  claimFever(): FeverClaim | null;
  /** 猫をなでた（威嚇されていないとき）。ごく低い確率で短い鉱脈フィーバー（起きたら true）。 */
  petCat(): boolean;
  /** 地底のワーム id を倒す（C6）。もういなければ null。 */
  popWorm(id: number): { money: number; golden: boolean } | null;
  /** マップが聞くのは掘ったとき（HUD など別の場所からのクリックも、最前線から数字を出すため）だけ。 */
  on(ev: "click", cb: (r: ClickResult) => void): () => void;
}
