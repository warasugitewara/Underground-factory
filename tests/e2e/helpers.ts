// 通しテストの共通の道具：ゲームを開く、セーブを置く、状態を読む、HUD の部品を探す。
// 地図（canvas）の上の位置は map-helpers.ts。
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { CONTENT } from "../../src/content";
import { checkAchievements } from "../../src/core/achievements";
import { buyMachines } from "../../src/core/actions";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";
import { boxOf, right } from "./map-helpers";

export { expect };

export const test = base.extend<{
  /** ページで起きたエラー（例外と console.error）。使うテストは、最後に空であることを確かめる。 */
  errors: string[];
}>({
  // Google Fonts には頼らない（届かない環境でも、代わりの字体で動くこと）
  page: async ({ page }, use) => {
    await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
    await use(page);
  },
  // ループの中の例外は loop.ts が受けて console.error に出す（pageerror にはならない）ので、両方を集める。
  // 外部のフォントなどが読めない環境の「Failed to load resource」は、ゲームの不具合ではないので数えない
  errors: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) {
        errors.push(m.text());
      }
    });
    await use(errors);
  },
});

/** スマホの画面（test.use に渡す）。 */
export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

/**
 * ゲームが動き出す（main.ts が window.__ugf を置く）まで待つ。起動の速さは機械しだいなので、
 * expect の5秒ではなく、テストの制限時間まで待つ。
 */
async function started(page: Page): Promise<void> {
  await page.waitForFunction(() => !!window.__ugf?.map);
  await expect(page.getByTestId("money")).toBeVisible();
}

/** ゲームを開く。 */
export async function boot(page: Page): Promise<void> {
  await page.goto("/");
  await started(page);
}

/** 読み込み直す。 */
export async function reload(page: Page): Promise<void> {
  await page.reload();
  await started(page);
}

/** text を本体のセーブとして、はじめに開くときに置く（読み込み直しでは置き直さない）。 */
export async function seedSave(page: Page, text: string): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem(key, value);
      sessionStorage.setItem("seeded", "1");
    },
    [MAIN_SAVE_KEY, text] as const,
  );
}

/**
 * 新しいゲームを edit で書き換えたセーブから開く。
 * 案内（「次にやること」）は隠しておく（ショップの行を光らせたり、地図に重なったりしないように）。
 */
export async function bootWith(page: Page, edit: (s: GameState) => void): Promise<void> {
  const s = newGame(Date.now());
  s.guide.hidden = true;
  edit(s);
  await seedSave(page, encode(s, s.now));
  await boot(page);
}

/** 機械の種類・置く層・台数。 */
type Machines = readonly [type: string, layer: string, n: number];

/** セーブに機械を足す（お金は減らさない）。 */
export function place(s: GameState, ...list: Machines[]): void {
  const money = s.money;
  s.money = Number.MAX_SAFE_INTEGER;
  const placed = list.map(([type, layer, n]) => buyMachines(s, CONTENT, type, layer, n));
  s.money = money;
  expect(placed, "置けた台数").toEqual(list.map(([, , n]) => n));
}

/**
 * 見ているあいだに稼ぎがひとりでに変わらないようにする：猫のボーナスは無し、鉱脈は出ない、
 * もう取れる実績（1つで全体 +1%）は取っておく。機械を置いたあとで呼ぶ。
 */
export function steady(s: GameState): void {
  s.cat.mood = 0;
  s.fever.nextSpawnAt = s.now + 3_600_000;
  checkAchievements(s, CONTENT);
}

/** 開いているゲームで、お金（と深さ）を from にしてから機械を買う。 */
export async function buyNow(
  page: Page,
  from: { money: number; depth?: number },
  ...list: Machines[]
): Promise<void> {
  const bought = await page.evaluate(
    ([from, list]) => {
      const { game } = window.__ugf!;
      Object.assign(game.state, from);
      return list.map(([type, layer, n]) => game.buyMachines(type, layer, n));
    },
    [from, list] as const,
  );
  expect(bought, "買えた台数").toEqual(list.map(([, , n]) => n));
}

/** いまのゲームの状態（写し）。 */
export const gameState = (page: Page): Promise<GameState> =>
  page.evaluate(() => window.__ugf!.game.state);

/** localStorage に入っている文字（無ければ null）。 */
export const stored = (page: Page, key: string): Promise<string | null> =>
  page.evaluate((k) => localStorage.getItem(k), key);

/** タブを隠す（別のタブへ移る・スマホで画面を閉じる）。ゲームはこのときに保存する。 */
export const hideTab = (page: Page): Promise<void> =>
  page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });

/** セーブの「その他」を開いて、そのダイアログを返す。 */
export async function openSaveMenu(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "セーブのその他の操作" }).click();
  const menu = page.getByRole("dialog", { name: "セーブのその他の操作" });
  await expect(menu).toBeVisible();
  return menu;
}

/** ショップの行（id は機械や強化の id）。 */
export const shopRow = (page: Page, id: string): Locator =>
  page.locator(`.hud-row[data-machine="${id}"]`);

/** 「◯◯を△ Gで買う」のボタン。 */
export const buyButton = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole("button", { name: new RegExp(`^${name}を.*で買う$`) });

/** 上の帯の、いまの稼ぎ（「+3.00/秒」）。 */
export const incomeText = (page: Page): Locator => page.locator(".hud-resources .money .sub");

/** 「+1,234/秒」「買うと +3.00/秒」と出ている数（万より小さいもの）。 */
export async function shownRate(l: Locator): Promise<number> {
  const text = (await l.textContent())!;
  return Number(/\+([\d.,]+)\/秒/.exec(text)![1]!.replaceAll(",", ""));
}

/** 画面の横幅に収まっていて、指で押せる大きさ（高さ 44px 以上）であること。 */
export async function expectTouchTarget(l: Locator, what?: string): Promise<void> {
  const b = await boxOf(l);
  expect(b.x, what).toBeGreaterThanOrEqual(0);
  expect(right(b), what).toBeLessThanOrEqual(l.page().viewportSize()!.width);
  expect(b.height, what).toBeGreaterThanOrEqual(44);
}
