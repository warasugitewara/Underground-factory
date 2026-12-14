import { expect, test, type Page } from "@playwright/test";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 家の中（猫小屋の中）：猫の世話の「家に入る」から開き、家具を買うと置かれて、猫の見た目を変えられる。
// 家具は2周目から（はじめての周回では、買えないことと、見た目は選べることを確かめる）。
// 中身は保存され、再読み込みしても残る。

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

async function bootWith(page: Page, edit: (s: GameState) => void): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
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

/** 猫の世話から家に入る（スマホでは先に猫の顔を押して世話を開く）。 */
async function enterHouse(page: Page) {
  const face = page.getByRole("button", { name: "猫の世話" });
  const enter = page.locator("[data-house-enter]");
  if (!(await enter.isVisible()) && (await face.isVisible())) await face.click();
  await enter.click();
  await expect(page.getByRole("dialog", { name: "猫の家" })).toBeVisible();
}

test("in the first run the house opens and the look can change, but furniture cannot be bought yet", async ({
  page,
}) => {
  const errors = await bootWith(page, (s) => {
    s.money = 1e9;
  });
  // 入る前は「家に入る」に印がある（地図の猫小屋の上にも吹き出し）。入ると消える
  const face = page.getByRole("button", { name: "猫の世話" });
  if (await face.isVisible()) await face.click();
  await expect(page.locator("[data-house-enter]")).toHaveClass(/news/);
  await enterHouse(page);
  const dialog = page.getByRole("dialog", { name: "猫の家" });
  await expect(dialog.locator("[data-house-locked]")).toContainText("2周目");
  await expect(
    dialog.locator('[data-furniture="cushion"]').getByRole("button", { name: "買う" }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "猫", exact: true }).click();
  await dialog.locator('[data-look="coat"]').getByRole("button", { name: "白猫" }).click();
  await expect(
    dialog.locator('[data-look="coat"]').getByRole("button", { name: "白猫" }),
  ).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "外に出る" }).click();
  await expect(page.locator("[data-house-enter]")).not.toHaveClass(/news/);
  expect(errors).toEqual([]);
});

test("buying furniture places it, the look can change, and both survive a reload", async ({
  page,
}) => {
  const errors = await bootWith(page, (s) => {
    s.stats.relocations = 1;
    s.money = 1e6;
  });
  await enterHouse(page);
  const dialog = page.getByRole("dialog", { name: "猫の家" });
  await expect(dialog.locator("[data-house-owned]")).toContainText("家具 0/12個");
  const cushion = dialog.locator('[data-furniture="cushion"]');
  await cushion.getByRole("button", { name: "買う" }).click();
  await expect(cushion.getByRole("button", { name: "しまう" })).toBeVisible();
  await expect(dialog.locator("[data-house-owned]")).toContainText("家具 1/12個");
  await expect(dialog.locator("[data-house-slots]")).toHaveText("壁 0/3・床 1/3");
  // しまって、また置く
  await cushion.getByRole("button", { name: "しまう" }).click();
  await cushion.getByRole("button", { name: "置く" }).click();
  // 猫の見た目
  await dialog.getByRole("button", { name: "猫", exact: true }).click();
  await dialog.locator('[data-look="coat"]').getByRole("button", { name: "黒猫" }).click();
  await expect(
    dialog.locator('[data-look="coat"]').getByRole("button", { name: "黒猫" }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    dialog.locator('[data-look="coat"]').getByRole("button", { name: /金色/ }),
  ).toBeDisabled();
  // Escape で外に出る（ダイアログの裏で掘らない）
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await page.reload();
  await expect(page.getByTestId("money")).toBeVisible();
  await enterHouse(page);
  const again = page.getByRole("dialog", { name: "猫の家" });
  await expect(again.locator("[data-house-owned]")).toContainText("家具 1/12個");
  await expect(
    again.locator('[data-furniture="cushion"]').getByRole("button", { name: "しまう" }),
  ).toBeVisible();
  await again.getByRole("button", { name: "外に出る" }).click();
  expect(errors).toEqual([]);
});
