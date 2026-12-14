import { expect, test, type Page } from "@playwright/test";
import { CONTENT } from "../../src/content";
import { BALANCE } from "../../src/content/balance";
import { buyMachines } from "../../src/core/actions";
import { checkAchievements } from "../../src/core/achievements";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 層の設定（I3 オーバークロック・I4 モジュールの枠。Ruling AR）。

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

/** state をセーブとして置いてから開く（再読み込みでは置き直さない）。 */
async function bootWith(page: Page, edit: (s: GameState) => void): Promise<void> {
  const s = newGame(Date.now());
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
}

/** 「+1,234/秒」の数。 */
const perSec = (text: string) => Number(/\+([\d.,]+)\/秒/.exec(text)![1]!.replaceAll(",", ""));

/** 岩盤まで掘った工場：岩盤の精錬（電動）が詰まっていて、電力はたっぷり。 */
function factory(s: GameState) {
  s.guide.hidden = true;
  s.cat.mood = 0;
  s.depth = 60;
  s.money = 1e9;
  buyMachines(s, CONTENT, "drill", "bedrock", 20);
  buyMachines(s, CONTENT, "belt", "bedrock", 10);
  buyMachines(s, CONTENT, "smelter", "bedrock", 2);
  buyMachines(s, CONTENT, "gen-coal", "bedrock", 5);
  buyMachines(s, CONTENT, "ship-depot", "surface", 10);
  s.money = 1e9;
  s.fever.nextSpawnAt = Date.now() + 3_600_000;
  checkAchievements(s, CONTENT);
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
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("ugf.ui.layerSettingsOpen")))
    .toBe("open");
  await expect(block).toContainText("電動の機械が速さ×1.25・電力×5");
  const income = page.locator(".hud-resources .money .sub");
  await expect(income).toHaveText(/^\+[\d.,]+\/秒$/);
  const before = perSec((await income.textContent())!);
  const achCount = () => page.evaluate(() => window.__ugf!.game.state.achievements.length);
  const achBefore = await achCount();

  const oc = block.getByRole("button", { name: "オーバークロック" });
  await expect(oc).toHaveAttribute("aria-pressed", "false");
  const preview = block.locator(".oc [data-effect]");
  await expect(preview).toHaveText(/^\+[\d.,]+\/秒$/);
  const gain = perSec((await preview.textContent())!);
  await oc.click();
  await expect(oc).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".hud-chips")).toContainText("オーバークロック 1層");
  await expect.poll(async () => perSec((await income.textContent())!)).toBeGreaterThan(before);
  const afterOc = perSec((await income.textContent())!);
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
  await expect.poll(async () => perSec((await income.textContent())!)).toBeGreaterThan(afterOc);
  // 2つ目の枠の値段
  await expect(
    page.getByRole("button", { name: /^岩盤のモジュールの枠を増やす（2\.40億 G）$/ }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__ugf!.game.state.achievements))
    .toEqual(expect.arrayContaining(["overclock-1", "module-1"]));
  await expect(block.locator("summary")).toContainText("オーバークロック 入・モジュール 1/1");
});

test("before 50 m there is no settings block", async ({ page }) => {
  await bootWith(page, (s) => {
    s.guide.hidden = true;
    s.depth = 30;
  });
  await expect(page.locator(".hud-layers")).toBeVisible();
  await expect(page.locator("[data-layer-settings]")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the layer settings heading is a full 44px touch target and opens on a tap", async ({
    page,
  }) => {
    await bootWith(page, factory);
    await page.getByRole("tab", { name: "機械" }).tap();
    const block = page.locator('[data-layer-settings="bedrock"]');
    const summary = block.locator("summary");
    await summary.scrollIntoViewIfNeeded();
    const b = (await summary.boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.x + b.width).toBeLessThanOrEqual(390);
    await summary.tap();
    await expect(block).toHaveAttribute("open", "");
  });
});
