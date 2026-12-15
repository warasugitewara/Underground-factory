import { expect, test, type Page } from "@playwright/test";
import { newGame } from "../../src/core/state";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 前の住所（GitHub Pages の「引っ越しました」のページ）から #ugf-import= でセーブを持って来る。
// 値は deploy/github-pages-moved/moved.js と同じ：セーブの文字列を UTF-8 → base64url（= なし）。

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

function save(earned: number): string {
  const now = Date.now();
  const s = newGame(now);
  s.earnedAllTime = earned;
  s.money = earned;
  s.guide.hidden = true;
  return encode(s, now);
}

const handoff = (text: string) => `/#ugf-import=${Buffer.from(text, "utf8").toString("base64url")}`;

/** text を本体のセーブとして置いてから開く（再読み込みでは置き直さない）。 */
async function seed(page: Page, text: string): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem(key!, value!);
      sessionStorage.setItem("seeded", "1");
    },
    [MAIN_SAVE_KEY, text],
  );
}

const earned = (page: Page) => page.evaluate(() => window.__ugf!.game.state.earnedAllTime);

test("with no save here, the handed-over save loads and leaves the URL", async ({ page }) => {
  await page.goto(handoff(save(777_777)));
  await page.waitForFunction(() => !!window.__ugf?.game);
  expect(await earned(page)).toBe(777_777);
  expect(page.url()).not.toContain("ugf-import");
  await expect(page.getByTestId("handoff-dialog")).toHaveCount(0);
});

test("with a save here, it asks first and keeps this browser's save on 'keep'", async ({
  page,
}) => {
  await seed(page, save(1_000));
  await page.goto(handoff(save(777_777)));
  await page.waitForFunction(() => !!window.__ugf?.game);
  const dialog = page.getByTestId("handoff-dialog");
  await expect(dialog).toBeVisible();
  expect(page.url()).not.toContain("ugf-import");
  expect(await earned(page)).toBe(1_000);
  await dialog.getByRole("button", { name: "いまのセーブのまま" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await earned(page)).toBe(1_000);
});

test("with a save here, choosing the handed-over save loads it", async ({ page }) => {
  await seed(page, save(1_000));
  await page.goto(handoff(save(777_777)));
  const dialog = page.getByTestId("handoff-dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "届いたセーブで遊ぶ" }).click();
  await expect(dialog).toHaveCount(0);
  await page.waitForFunction(() => window.__ugf?.game.state.earnedAllTime === 777_777);
});

test("a cut value shows a notice and starts normally", async ({ page }) => {
  await page.goto("/#ugf-import=abcde");
  await page.waitForFunction(() => !!window.__ugf?.game);
  await expect(page.getByText("前の場所のセーブを受け取れませんでした")).toBeVisible();
  expect(page.url()).not.toContain("ugf-import");
});
