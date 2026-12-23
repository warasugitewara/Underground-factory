// HUD が地図のどこを隠しているかを測る（鉱脈を見えるところに出し、地上を帯の下まで下ろせるようにするため）。
import type { ScreenCover } from "./render/map-view";

/** 画面の上の四角（getBoundingClientRect のうち、使うところだけ）。 */
export type Box = Pick<DOMRect, "left" | "top" | "right" | "bottom" | "width" | "height">;

/** HUD のうち、地図の端を隠しているもの。 */
const HUD_COVER_SELECTOR = "#hud .hud-resources, #hud .hud-mapctl, #hud .hud-shop, #hud .hud-cat";
/** 上に浮かぶ HUD（お金の帯と効果チップ）。案内やおかえりは一時的なので数えない。 */
const HUD_TOP_SELECTOR = "#hud .hud-resources, #hud .hud-chips";
/** 上の HUD と地上のあいだにあける隙間（画面 px）。 */
const HUD_TOP_GAP = 6;

/** HUD に隠れている、地図の端の幅（画面の px）。 */
export const hudCover = (host: HTMLElement): ScreenCover =>
  coverOf(host.getBoundingClientRect(), shownBoxes(HUD_COVER_SELECTOR));

/** 地図の上で、お金の帯と効果チップに隠れる高さ（画面 px。無ければ 0）。 */
export const hudTopCover = (host: HTMLElement): number =>
  topCoverOf(host.getBoundingClientRect(), shownBoxes(HUD_TOP_SELECTOR));

/** いま画面に出ているもの（大きさのあるもの）の四角。 */
function shownBoxes(selector: string): Box[] {
  return [...document.querySelectorAll<HTMLElement>(selector)]
    .map((el) => el.getBoundingClientRect())
    .filter((b) => b.width !== 0 && b.height !== 0);
}

/**
 * panels が map の端を隠す幅。縦長のもの（PC の店・地図の操作）は近いほうの左右から、
 * 横長のもの（お金の帯・猫・スマホのシート）は近いほうの上下から隠すものとして数える。
 */
export function coverOf(map: Box, panels: readonly Box[]): ScreenCover {
  const cover: ScreenCover = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const b of panels) {
    if (b.height > b.width) {
      if (b.left + b.width / 2 > map.left + map.width / 2) {
        cover.right = Math.max(cover.right, map.right - b.left);
      } else cover.left = Math.max(cover.left, b.right - map.left);
    } else if (b.top + b.height / 2 < map.top + map.height / 2) {
      cover.top = Math.max(cover.top, b.bottom - map.top);
    } else cover.bottom = Math.max(cover.bottom, map.bottom - b.top);
  }
  return cover;
}

/** panels のいちばん下までの、map の上端からの高さ（隙間を足して px に切り上げ。隠れていなければ 0）。 */
export function topCoverOf(map: Box, panels: readonly Box[]): number {
  let bottom = 0;
  for (const b of panels) bottom = Math.max(bottom, b.bottom - map.top);
  return bottom > 0 ? Math.ceil(bottom + HUD_TOP_GAP) : 0;
}
