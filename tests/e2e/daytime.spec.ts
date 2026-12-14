import { expect, test, type Page } from "@playwright/test";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

import { DAY_MS, GAME_HOUR_MS, START_HOUR } from "../../src/core/daytime";

// 地上の昼夜（24 分で一日）：上の帯に日付と時刻が出て、地図の空が時間帯で変わる。
// 時刻は遊んだ時間＋留守の時間から出す（stats.playMs + stats.awayMs）。

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

/** state をセーブとして置いてから開く（再読み込みでは置き直さない）。 */
async function bootWith(page: Page, edit: (s: GameState) => void): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // 外部のフォントなどが読めない環境の「Failed to load resource」は、ゲームの不具合ではないので数えない
  page.on(
    "console",
    (m) =>
      m.type() === "error" &&
      !m.text().startsWith("Failed to load resource") &&
      errors.push(m.text()),
  );
  const s = newGame(Date.now());
  s.guide.hidden = true;
  edit(s);
  const text = encode(s, s.now);
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem(key!, value!);
      sessionStorage.setItem("seeded", "1");
    },
    [MAIN_SAVE_KEY, text],
  );
  await page.goto("/");
  await expect(page.getByTestId("money")).toBeVisible();
  await page.waitForFunction(() => !!window.__ugf?.map);
  return errors;
}

/** 「n 日目の h 時」になる留守の時間。 */
const at = (day: number, hour: number) => (day - 1) * DAY_MS + (hour - START_HOUR) * GAME_HOUR_MS;

test("a new game shows day 1 in the morning", async ({ page }) => {
  const errors = await bootWith(page, () => {});
  const clock = page.getByTestId("clock");
  await expect(clock).toContainText("1日目");
  await expect(clock).toContainText("朝");
  await expect(clock).toContainText(/0[78]:\d\d/);
  await expect(page.locator("canvas").first()).toHaveAttribute("data-daytime", "morning");
  expect(errors).toEqual([]);
});

test("the clock follows time played and time away, and the sky follows the clock", async ({
  page,
}) => {
  const errors = await bootWith(page, (s) => {
    s.stats.awayMs = at(3, 12);
  });
  const clock = page.getByTestId("clock");
  await expect(clock).toContainText("3日目");
  await expect(clock).toContainText("昼");
  await expect(page.locator("canvas").first()).toHaveAttribute("data-daytime", "day");
  // 夜まで進める（地上の時計は遊んだ時間でも進む）
  await page.evaluate((ms) => {
    window.__ugf!.game.state.stats.playMs += ms;
  }, 10 * GAME_HOUR_MS);
  await expect(clock).toContainText("夜");
  await expect(page.locator("canvas").first()).toHaveAttribute("data-daytime", "night");
  expect(errors).toEqual([]);
});
