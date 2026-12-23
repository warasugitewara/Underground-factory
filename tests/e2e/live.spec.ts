import type { Page } from "@playwright/test";
import { boot, buyNow, expect, reload, test } from "./helpers";
import { center, machineBox, mapCanvas } from "./map-helpers";

// いまの速さと倍率（Ruling AY）：地図の工程の見出しの下の数字、「数値」の切り替え、機械の説明の内訳。
// canvas の中は DOM から見えないので、地図はいちばん上の層の採掘の行を canvas の data-live-mine に写す。

/** 表土にドリル 2 台とベルト 1 台、地上に出荷所を置く（稼ぎが出る）。 */
const build = (page: Page) =>
  buyNow(
    page,
    { money: 10_000 },
    ["drill", "topsoil", 2],
    ["belt", "topsoil", 1],
    ["ship-depot", "surface", 1],
  );

test("live numbers show under 採掘 by default; 「数値」 hides them and stays off after a reload", async ({
  page,
}) => {
  await boot(page);
  await build(page);
  const canvas = mapCanvas(page);
  const toggle = page.getByRole("button", { name: "数値" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(canvas).toHaveAttribute("data-numbers", "on");
  await expect(canvas).toHaveAttribute("data-live-mine", /^[\d.,]+\/秒 ×\d+\.\d$/);
  // 置く層のボタンにも、その層のいまの稼ぎ
  const chip = page.getByRole("group", { name: "置く層" }).getByRole("button", { name: /表土/ });
  await expect(chip.locator("[data-earn]")).toHaveText(/^\+[\d.,]+\/秒$/);

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(canvas).toHaveAttribute("data-numbers", "off");
  await expect(canvas).not.toHaveAttribute("data-live-mine");
  await expect(chip.locator("[data-earn]")).toHaveCount(0);

  await reload(page);
  await build(page);
  await expect(page.getByRole("button", { name: "数値" })).toHaveAttribute("aria-pressed", "false");
  await expect(canvas).toHaveAttribute("data-numbers", "off");
  await page.waitForTimeout(600);
  await expect(canvas).not.toHaveAttribute("data-live-mine");

  await page.getByRole("button", { name: "数値" }).click();
  await expect(canvas).toHaveAttribute("data-live-mine", /\/秒 ×/);
});

test("the machine card shows the total multiplier and what runs now", async ({ page }) => {
  await boot(page);
  await build(page);
  const p = center(await machineBox(page, "drill"));
  await page.mouse.move(p.x, p.y);
  const card = page.getByTestId("machine-info");
  await expect(card).toBeVisible();
  await expect(card).toContainText("合計 ×");
  await expect(card).toContainText(/いま [\d.,]+\/秒/);
});

test("with no 出荷所 the banner names 出荷 as the bottleneck", async ({ page }) => {
  await boot(page);
  await buyNow(page, { money: 10_000 }, ["drill", "topsoil", 1], ["belt", "topsoil", 1]);
  await expect(page.locator(".hud-bottleneck")).toHaveText("いまのボトルネック：出荷");
  await buyNow(page, { money: 10_000 }, ["ship-depot", "surface", 1]);
  await expect(page.locator(".hud-bottleneck")).toHaveText("いまのボトルネック：表土の採掘");
});

test("the top bar says how long until the next layer", async ({ page }) => {
  await boot(page);
  const next = page.getByTestId("next-layer");
  await expect(next).toHaveText("岩盤まで：掘削機で進む");
  await buyNow(page, { money: 1_000 }, ["digger", "frontier", 1]);
  await expect(next).toHaveText(/^岩盤まで あと\d+(秒|分|時間)$/);
});
