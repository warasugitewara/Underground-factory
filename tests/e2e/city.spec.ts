import { expect, test, type Page } from "@playwright/test";
import { CONTENT } from "../../src/content";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 工場都市（Ruling AW）：2周目から「都市」タブに出て、お金を注ぎ込むと建物が建ち、地上に絵が出る。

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

test("the city tab is not there in the first run", async ({ page }) => {
  await bootWith(page, (s) => {
    s.money = 1e11;
  });
  await expect(page.getByRole("tab", { name: "都市" })).toHaveCount(0);
});

test("in the second run, pouring money fills the bar and building the first stage shows it on the surface", async ({
  page,
}) => {
  const first = CONTENT.city[0]!.cost;
  const errors = await bootWith(page, (s) => {
    s.stats.relocations = 1;
    s.money = first * 3;
  });
  await page.getByRole("tab", { name: "都市" }).click();
  const body = page.locator("#hud-shop-body");
  const stage1 = body.locator('[data-city-stage="1"]');
  await expect(stage1).toHaveAttribute("data-state", "building");
  await expect(stage1).toContainText("社員寮");
  const bar = stage1.getByRole("progressbar");
  await expect(bar).toHaveAttribute("aria-valuenow", "0");
  // 10%（いまのお金の1割＝値段の3割）
  await body.locator('[data-city-pour="10"]').click();
  await expect(bar).toHaveAttribute("aria-valuenow", /^(29|30)$/);
  await expect(page.locator("canvas").first()).toHaveAttribute("data-city-buildings", "0");
  // 全部：残りだけ入って完成する
  await body.locator('[data-city-pour="all"]').click();
  await expect(stage1).toHaveAttribute("data-state", "done");
  await expect(stage1).toContainText("完成");
  await expect(body.locator('[data-city-stage="2"]')).toHaveAttribute("data-state", "building");
  await expect(page.getByText("「社員寮」が完成した！")).toBeVisible();
  await expect(page.locator("canvas").first()).toHaveAttribute("data-city-buildings", "1");
  expect(errors).toEqual([]);
});

test("completing the last stage shows the clear panel once, with the play time", async ({
  page,
}) => {
  const last = CONTENT.city.at(-1)!.cost;
  await bootWith(page, (s) => {
    s.stats.relocations = 1;
    s.city.built = CONTENT.city.length - 1;
    s.money = last * 2;
  });
  await page.getByRole("tab", { name: "都市" }).click();
  await page.locator('[data-city-pour="all"]').click();
  const clear = page.locator("[data-city-clear]");
  await expect(clear).toBeVisible();
  await expect(clear).toContainText("工場都市、完成！");
  await clear.getByRole("button", { name: "閉じる" }).click();
  await expect(clear).toHaveCount(0);
  await expect(page.locator("[data-city-record]")).toBeVisible();
  await expect(page.locator("[data-city-pour]")).toHaveCount(0);
  await expect(page.locator("canvas").first()).toHaveAttribute("data-city-buildings", "5");
});
