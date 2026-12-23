import { BALANCE } from "../../src/content/balance";
import type { GameState } from "../../src/core/types";
import {
  bootWith,
  expect,
  expectTouchTarget,
  gameState,
  incomeText,
  PHONE,
  place,
  shownRate,
  steady,
  stored,
  test,
} from "./helpers";

// 層の設定（I3 オーバークロック・I4 モジュールの枠。Ruling AR）。

/** 岩盤まで掘った工場：岩盤の精錬（電動）が詰まっていて、電力はたっぷり。 */
function factory(s: GameState) {
  s.depth = 60;
  s.money = 1e9;
  place(
    s,
    ["drill", "bedrock", 20],
    ["belt", "bedrock", 10],
    ["smelter", "bedrock", 2],
    ["gen-coal", "bedrock", 5],
    ["ship-depot", "surface", 10],
  );
  steady(s);
}

test("past 50 m: overclock a layer and fill a bought slot; the chip and the income change", async ({
  page,
}) => {
  await bootWith(page, factory);
  const block = page.locator('[data-layer-settings="bedrock"]');
  await expect(block).toBeVisible();
  // はじめは閉じて一行の要約だけ（機械の行を上に出す）。開くとこの端末に覚える
  await expect(block).not.toHaveAttribute("open");
  await expect(block.locator("summary")).toHaveText(
    "岩盤の設定オーバークロック 切・モジュールの枠なし",
  );
  await expect(block.getByRole("button", { name: "オーバークロック" })).toBeHidden();
  await block.locator("summary").click();
  await expect(block).toHaveAttribute("open");
  await expect.poll(() => stored(page, "ugf.ui.layerSettingsOpen")).toBe("open");
  await expect(block).toContainText("電動の機械が速さ×1.25・電力×5");
  const income = incomeText(page);
  await expect(income).toHaveText(/^\+[\d.,]+\/秒$/);
  const before = await shownRate(income);
  const achCount = async () => (await gameState(page)).achievements.length;
  const achBefore = await achCount();

  const oc = block.getByRole("button", { name: "オーバークロック" });
  await expect(oc).toHaveAttribute("aria-pressed", "false");
  const preview = block.locator(".oc [data-effect]");
  await expect(preview).toHaveText(/^\+[\d.,]+\/秒$/);
  const gain = await shownRate(preview);
  await oc.click();
  await expect(oc).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".hud-chips")).toContainText("オーバークロック 1層");
  await expect.poll(() => shownRate(income)).toBeGreaterThan(before);
  const afterOc = await shownRate(income);
  // 「だいたいその分」。ただし実績（限界突破、待つあいだに稼ぎの実績も）は1つで工場全体に +1% なので、
  // そのぶん（増えた実績の数×1% を、オーバークロック後の稼ぎ全体に）と表示の丸めは上に許す
  const gainedAch = (await achCount()) - achBefore;
  expect(afterOc - before).toBeGreaterThanOrEqual(gain * 0.97);
  expect(afterOc - before).toBeLessThanOrEqual(
    (before + gain) * (1 + gainedAch * BALANCE.achievementBonus) - before + 1.5,
  );
  // 切ると減る、と見せる
  await expect(preview).toHaveText(/^−[\d.,]+\/秒$/);

  // モジュールの説明は、枠を買う前から見える（触って選ぶ人・キーボードの人も読める）
  await expect(block.locator('[data-module-desc="speed"]')).toBeVisible();
  await expect(block.locator('[data-module-desc="speed"]')).toHaveText(
    "速度電動の機械が速さ×1.25・電力×1.6",
  );
  await expect(block.locator('[data-module-desc="prod"]')).toContainText(
    "この層の品物の値段×1.15・機械の速さ×0.9・電力×1.3",
  );
  await expect(block.locator('[data-module-desc="eff"]')).toContainText("電動の機械の電力×0.7");

  // 枠を買って、速度をはめる（キーボードでも押せる）
  const buy = page.getByRole("button", { name: /^岩盤のモジュールの枠を増やす（240万 G）$/ });
  await expect(buy).toBeEnabled();
  await buy.focus();
  await page.keyboard.press("Enter");
  const slot = block.getByRole("group", { name: "枠1" });
  await expect(slot).toBeVisible();
  await expect(slot.getByRole("button", { name: /^空き/ })).toHaveAttribute("aria-pressed", "true");
  const speed = slot.getByRole("button", { name: /^速度/ });
  await expect(speed).toContainText(/\+[\d.,]+\/秒/);
  await expect(speed).toHaveAccessibleDescription(/電動の機械が速さ×1\.25・電力×1\.6/);
  await speed.click();
  await expect(speed).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => shownRate(income)).toBeGreaterThan(afterOc);
  // 2つ目の枠の値段
  await expect(
    page.getByRole("button", { name: /^岩盤のモジュールの枠を増やす（2\.40億 G）$/ }),
  ).toBeVisible();
  await expect
    .poll(async () => (await gameState(page)).achievements)
    .toEqual(expect.arrayContaining(["overclock-1", "module-1"]));
  await expect(block.locator("summary")).toContainText("オーバークロック 入・モジュール 1/1");
});

test("before 50 m there is no settings block", async ({ page }) => {
  await bootWith(page, (s) => {
    s.depth = 30;
  });
  await expect(page.locator(".hud-layers")).toBeVisible();
  await expect(page.locator("[data-layer-settings]")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use(PHONE);

  test("the layer settings heading is a full 44px touch target and opens on a tap", async ({
    page,
  }) => {
    await bootWith(page, factory);
    await page.getByRole("tab", { name: "機械" }).tap();
    const block = page.locator('[data-layer-settings="bedrock"]');
    const summary = block.locator("summary");
    await summary.scrollIntoViewIfNeeded();
    await expectTouchTarget(summary);
    await summary.tap();
    await expect(block).toHaveAttribute("open", "");
  });
});
