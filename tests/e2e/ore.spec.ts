import { expect, test, type Page } from "@playwright/test";
import { CONTENT } from "../../src/content";
import { buyMachines } from "../../src/core/actions";
import { checkAchievements } from "../../src/core/achievements";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 鉱石処理（I1・Ruling AV）：移転したあと、設計図の「鉱石処理の研究」で開くエンドコンテンツ。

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

/** 2回目の工場の岩盤：採掘 4/秒（粉砕機1台で全部処理できる）、電力は足りている。 */
function secondRun(lab: boolean) {
  return (s: GameState) => {
    s.guide.hidden = true;
    s.cat.mood = 0;
    s.depth = 60;
    s.money = 1e9;
    s.stats.relocations = 1;
    s.blueprints.total = 30;
    s.blueprints.unspent = lab ? 10 : 30;
    if (lab) s.blueprints.upgrades = ["bp-ore-lab"];
    buyMachines(s, CONTENT, "drill", "bedrock", 4);
    buyMachines(s, CONTENT, "belt", "bedrock", 2);
    buyMachines(s, CONTENT, "gen-coal", "bedrock", 3);
    buyMachines(s, CONTENT, "ship-depot", "surface", 2);
    s.money = 1e9;
    s.fever.nextSpawnAt = Date.now() + 3_600_000;
    checkAchievements(s, CONTENT);
  };
}

test("with 鉱石処理の研究, a crusher can be bought and the layer's line shows 処理：値段 ×2.0", async ({
  page,
}) => {
  await bootWith(page, secondRun(true));
  const line = page.locator('[data-process-line="bedrock"]');
  await expect(line).toHaveText("処理：値段 ×1.0");
  const row = page.locator('.hud-row[data-machine="crusher"]');
  await expect(row).toBeVisible();
  await expect(row).toContainText("粉砕機");
  await expect(row.locator("[data-effect]")).toHaveText(/^買うと \+[\d.,]+\/秒$/);
  await row.getByRole("button", { name: /^粉砕機を.*で買う$/ }).click();
  await expect(line).toHaveText("処理：値段 ×2.0");
  await expect(row).toContainText("×1");
});

test("before 鉱石処理の研究 there is no processing in the shop; the 転生 tab offers it", async ({
  page,
}) => {
  await bootWith(page, secondRun(false));
  await expect(page.locator(".hud-row[data-machine]").first()).toBeVisible();
  await expect(page.locator('.hud-row[data-machine="crusher"]')).toHaveCount(0);
  await expect(page.locator("[data-process-line]")).toHaveCount(0);
  await expect(page.locator("#hud-shop-body")).not.toContainText("粉砕機");
  await page.getByRole("tab", { name: "転生" }).click();
  const lab = page.locator('.hud-row[data-machine="bp-ore-lab"]');
  await expect(lab).toContainText("鉱石処理の研究");
  await lab.getByRole("button", { name: /^鉱石処理の研究を.*で買う$/ }).click();
  await page.getByRole("tab", { name: "機械" }).click();
  await expect(page.locator('.hud-row[data-machine="crusher"]')).toBeVisible();
  await expect(page.locator('[data-process-line="bedrock"]')).toHaveText("処理：値段 ×1.0");
});
