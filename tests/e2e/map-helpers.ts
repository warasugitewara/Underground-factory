// 地図（canvas）の上の位置と、画面の四角。canvas の中は DOM から見えないので、main.ts が置く
// 小さなデバッグ用の窓口 window.__ugf の配置とカメラから求める。
import { expect, type Locator, type Page } from "@playwright/test";
import { CONTENT } from "../../src/content";
import { yToDepth, type Rect } from "../../src/render/world";

/** 画面の上の点と四角（px）。四角は Playwright の boundingBox と同じ形。 */
export interface Pt {
  x: number;
  y: number;
}
export interface Box extends Pt {
  width: number;
  height: number;
}

export const center = (b: Box): Pt => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
export const right = (b: Box): number => b.x + b.width;
export const bottom = (b: Box): number => b.y + b.height;

/** 2つの四角が重なるか。 */
export const overlap = (a: Box, b: Box): boolean =>
  a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);

/** HUD の部品の四角（出ていなければ失敗）。 */
export async function boxOf(l: Locator): Promise<Box> {
  const b = await l.boundingBox();
  expect(b, "画面に出ている").not.toBeNull();
  return b!;
}

/** 地図の canvas（描いているものの一部を data-… に写している）。 */
export const mapCanvas = (page: Page): Locator => page.locator("#map canvas");

/** 地図の座標の四角が、画面のどこに見えるか。 */
async function onScreen(page: Page, world: Rect): Promise<Box> {
  return page.evaluate((r) => {
    const u = window.__ugf!;
    const host = document.getElementById("map")!.getBoundingClientRect();
    const a = u.toScreen(r);
    const b = u.toScreen({ x: r.x + r.w, y: r.y + r.h });
    return { x: host.x + a.x, y: host.y + a.y, width: b.x - a.x, height: b.y - a.y };
  }, world);
}

/** 掘削面。 */
export const digFaceBox = async (page: Page): Promise<Box> =>
  onScreen(page, await page.evaluate(() => window.__ugf!.layout().digFace));

/** 地上（世界のいちばん上。左右の端は世界の端）。 */
export const surfaceBox = async (page: Page): Promise<Box> =>
  onScreen(page, await page.evaluate(() => window.__ugf!.layout().surface));

/** 層 id（掘っていないところも含む）。 */
export const layerBox = async (page: Page, id: string): Promise<Box> =>
  onScreen(
    page,
    await page.evaluate((id) => window.__ugf!.layout().layers.find((l) => l.id === id)!.rect, id),
  );

/** type の機械のうち、はじめの1台（tier：まとめた機械なら 2 か 3）。 */
export async function machineBox(page: Page, type: string, tier = 1): Promise<Box> {
  const slot = await page.evaluate(
    ([type, tier]) => {
      const u = window.__ugf!;
      const m = u.game.state.machines.find((x) => x.type === type && (x.tier ?? 1) === tier);
      return m && u.layout().slots.get(m.id);
    },
    [type, tier] as const,
  );
  expect(slot, `${type} が地図にある`).toBeDefined();
  return onScreen(page, slot!);
}

/** カメラ（中心の座標と拡大率）。 */
export const camera = (page: Page) => page.evaluate(() => window.__ugf!.map.camera());

/** 画面の四角 b の真ん中が高さ y に来るように、地図を上下に動かす。 */
export async function scrollMap(page: Page, b: Box, y: number): Promise<void> {
  const cam = await camera(page);
  const depth = yToDepth(cam.y + (center(b).y - y) / cam.zoom, CONTENT);
  await page.evaluate((d) => window.__ugf!.map.jumpToDepth(d), depth);
}

/** 点 p でマウスや指を受けるのは地図であること（HUD に隠れていない）。 */
export async function expectMapAt(page: Page, p: Pt): Promise<void> {
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return el?.matches("#map canvas") ? "地図" : (el?.outerHTML.slice(0, 200) ?? null);
  }, p);
  expect(hit).toBe("地図");
}

/** 地図がいまの状態を描き終えるまで（2フレーム）待つ。 */
export const mapDrawn = (page: Page): Promise<void> =>
  page.evaluate(
    () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
  );
