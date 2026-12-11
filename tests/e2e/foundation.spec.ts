import { expect, test, type Page } from "@playwright/test";
import { buyMachine } from "../../src/core/actions";
import { CONTENT } from "../../src/content";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 土台（性能とセーブ）：1本のループ、新しい版のセーブを守る。

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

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

/** 表土のラインが動いている工場。 */
function factory(now: number): GameState {
  const s = newGame(now);
  s.money = 1e6;
  s.guide.hidden = true;
  for (const [t, l] of [
    ["drill", "topsoil"],
    ["belt", "topsoil"],
    ["ship-depot", "surface"],
  ] as const)
    buyMachine(s, CONTENT, t, l);
  return s;
}

test("one loop: coming back after a long gap catches up the time away", async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  const s = factory(now);
  await seed(page, encode(s, now));
  await page.goto("/");
  await expect(page.getByTestId("money")).toBeVisible();
  await page.waitForFunction(() => !!window.__ugf?.map);
  const before = await page.evaluate(() => window.__ugf!.game.state.money);
  // 2時間、フレームが来なかった（タブを隠していた・スリープしていた）
  await page.clock.fastForward("02:00:00");
  await expect(page.getByRole("status").filter({ hasText: "おかえり！留守の" })).toBeVisible();
  const after = await page.evaluate(() => window.__ugf!.game.state.money);
  expect(after).toBeGreaterThan(before);
});
