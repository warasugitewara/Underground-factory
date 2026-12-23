import type { Locator, Page } from "@playwright/test";
import { CONTENT } from "../../src/content";
import { bootWith, expect, reload, test } from "./helpers";

// 家の中（猫小屋の中）：猫の世話の「家に入る」から開き、家具を買うと置かれて、猫の見た目を変えられる。
// 家具は2周目から（はじめての周回では、買えないことと、見た目は選べることを確かめる）。
// 中身は保存され、再読み込みしても残る。

/** 猫の世話から家に入って、家の中のダイアログを返す。 */
async function enterHouse(page: Page): Promise<Locator> {
  await page.locator("[data-house-enter]").click();
  const house = page.getByRole("dialog", { name: "猫の家" });
  await expect(house).toBeVisible();
  return house;
}

/** 家の中の「猫」で、毛の色を選ぶボタン。 */
const coat = (house: Locator, name: string | RegExp) =>
  house.locator('[data-look="coat"]').getByRole("button", { name });

test("in the first run the house opens and the look can change, but furniture cannot be bought yet", async ({
  page,
  errors,
}) => {
  await bootWith(page, (s) => {
    s.money = 1e9;
  });
  // 入る前は「家に入る」に印がある（地図の猫小屋の上にも吹き出し）。入ると消える
  await expect(page.locator("[data-house-enter]")).toHaveClass(/news/);
  const dialog = await enterHouse(page);
  await expect(dialog.locator("[data-house-locked]")).toContainText("2周目");
  await expect(
    dialog.locator('[data-furniture="cushion"]').getByRole("button", { name: "買う" }),
  ).toBeDisabled();
  await dialog.getByRole("button", { name: "猫", exact: true }).click();
  await coat(dialog, "白猫").click();
  await expect(coat(dialog, "白猫")).toHaveAttribute("aria-pressed", "true");
  await dialog.getByRole("button", { name: "外に出る" }).click();
  await expect(page.locator("[data-house-enter]")).not.toHaveClass(/news/);
  expect(errors).toEqual([]);
});

test("buying furniture places it, the look can change, and both survive a reload", async ({
  page,
  errors,
}) => {
  await bootWith(page, (s) => {
    s.stats.relocations = 1;
    s.money = 1e6;
  });
  const all = CONTENT.furniture.length;
  const dialog = await enterHouse(page);
  await expect(dialog.locator("[data-house-owned]")).toContainText(`家具 0/${all}個`);
  const cushion = dialog.locator('[data-furniture="cushion"]');
  await cushion.getByRole("button", { name: "買う" }).click();
  await expect(cushion.getByRole("button", { name: "しまう" })).toBeVisible();
  await expect(dialog.locator("[data-house-owned]")).toContainText(`家具 1/${all}個`);
  await expect(dialog.locator("[data-house-slots]")).toHaveText("壁 0/3・床 1/3");
  // しまって、また置く
  await cushion.getByRole("button", { name: "しまう" }).click();
  await cushion.getByRole("button", { name: "置く" }).click();
  // 猫の見た目
  await dialog.getByRole("button", { name: "猫", exact: true }).click();
  await coat(dialog, "黒猫").click();
  await expect(coat(dialog, "黒猫")).toHaveAttribute("aria-pressed", "true");
  await expect(coat(dialog, /金色/)).toBeDisabled();
  // Escape で外に出る（ダイアログの裏で掘らない）
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await reload(page);
  const again = await enterHouse(page);
  await expect(again.locator("[data-house-owned]")).toContainText(`家具 1/${all}個`);
  await expect(
    again.locator('[data-furniture="cushion"]').getByRole("button", { name: "しまう" }),
  ).toBeVisible();
  await again.getByRole("button", { name: "外に出る" }).click();
  expect(errors).toEqual([]);
});
