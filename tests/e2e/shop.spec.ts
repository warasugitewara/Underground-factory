import { expect, test, type Page } from "@playwright/test";
import { CONTENT } from "../../src/content";
import { buyMachines } from "../../src/core/actions";
import { checkAchievements } from "../../src/core/achievements";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// ショップ：実績の一覧（チップから開く）、機械のまとめ買い、層専用の機械。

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

/** 案内は隠しておく（ショップの行を光らせないように）。 */
const quiet = (s: GameState) => {
  s.guide.hidden = true;
};

test("the achievement chip opens the achievement tab with every achievement and its reward", async ({
  page,
}) => {
  await bootWith(page, (s) => {
    quiet(s);
    s.achievements = ["earn-1k", "depth-50", "clicks-1"];
    s.earnedAllTime = 5_000;
    s.depth = 60;
    s.stats.clicks = 40;
  });
  await expect(page.getByRole("tab", { name: "機械" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "実績 +3%" }).click();
  await expect(page.getByRole("tab", { name: "実績" })).toHaveAttribute("aria-selected", "true");
  const body = page.locator("#hud-shop-body");
  const total = CONTENT.achievements.length;
  await expect(body).toContainText(`実績 3/${total}・1つにつき全体の生産 +1%（いま +3%）`);
  await expect(body.locator("[data-ach]")).toHaveCount(total);
  const got = body.locator('[data-ach="depth-50"]');
  await expect(got).toContainText("岩盤が見えた");
  await expect(got).toContainText("達成");
  // まだのものも条件を見せ、数で測れるものは進み具合も
  const next = body.locator('[data-ach="clicks-100"]');
  await expect(next).toContainText("腕ならし");
  await expect(next).toContainText("100回クリックする。");
  await expect(next).toContainText("40/100回");
});

test("buying ×10 adds ten machines and takes the total shown on the button", async ({ page }) => {
  await bootWith(page, (s) => {
    quiet(s);
    s.money = 100_000;
  });
  await page
    .getByRole("group", { name: "まとめ買い" })
    .getByRole("button", { name: "×10", exact: true })
    .click();
  const buy = page.getByRole("button", { name: /^採掘ドリルを10台 .* Gで買う$/ });
  await expect(buy).toBeEnabled();
  await expect(buy).toContainText("×10");
  const label = (await buy.getAttribute("aria-label"))!;
  const total = Number(/10台 ([\d,]+) G/.exec(label)![1]!.replaceAll(",", ""));
  expect(total).toBeGreaterThan(150);

  const before = await page.evaluate(() => window.__ugf!.game.state.money);
  await buy.click();
  const row = page.locator('.hud-row[data-machine="drill"]');
  await expect(row).toContainText("採掘ドリル×10");
  const after = await page.evaluate(() => window.__ugf!.game.state.money);
  expect(before - after).toBe(total);
  expect(
    await page.evaluate(
      () => window.__ugf!.game.state.machines.filter((m) => m.type === "drill").length,
    ),
  ).toBe(10);

  // 選んだ数はこの端末に残る
  await page.reload();
  await expect(page.getByRole("button", { name: "×10", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a machine for another layer is listed but not for sale; its button switches the layer", async ({
  page,
}) => {
  await bootWith(page, (s) => {
    quiet(s);
    s.depth = 900;
    s.money = 1e15;
  });
  const layers = page.getByRole("group", { name: "置く層" });
  await layers.getByRole("button", { name: "表土" }).click();
  await expect(layers.getByRole("button", { name: "表土" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const row = page.locator('.hud-row[data-machine="gen-geo"]');
  await expect(row).toContainText("マグマ層専用（マグマの熱を使う）");
  await expect(page.getByRole("button", { name: /^地熱発電機を.*で買う$/ })).toHaveCount(0);
  // 石炭発電機はどこにでも置ける
  await expect(page.getByRole("button", { name: /^石炭発電機を.*で買う$/ })).toBeEnabled();

  await row.getByRole("button", { name: "置く層をマグマ層にする" }).click();
  await expect(layers.getByRole("button", { name: "マグマ層" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const buy = page.getByRole("button", { name: /^地熱発電機を.*で買う$/ });
  await expect(buy).toBeEnabled();
  await buy.click();
  expect(
    await page.evaluate(() =>
      window.__ugf!.game.state.machines.filter((m) => m.type === "gen-geo").map((m) => m.layer),
    ),
  ).toEqual(["magma"]);
});

test("with five achievements the kitten upgrade is for sale; buying it shows the 子猫の手伝い chip", async ({
  page,
}) => {
  let n = 0;
  await bootWith(page, (s) => {
    quiet(s);
    s.depth = 60;
    s.stats.clicks = 40;
    s.earnedAllTime = 5_000;
    s.money = 1e6;
    s.upgrades = ["drill-1"]; // 「はじめての強化」は先に（子猫を買っても実績が増えないように）
    buyMachines(s, CONTENT, "drill", "topsoil", 2);
    buyMachines(s, CONTENT, "belt", "topsoil", 1);
    buyMachines(s, CONTENT, "ship-depot", "surface", 1);
    s.money = 60_000;
    checkAchievements(s, CONTENT); // 開いてすぐ実績が増えてミルクが変わらないように
    n = s.achievements.length;
  });
  expect(n).toBe(5);
  const chips = page.getByRole("list", { name: "発動中の効果" });
  await expect(chips).not.toContainText("子猫の手伝い");
  await page.getByRole("tab", { name: "効果" }).click();
  const row = page.locator('.hud-row[data-machine="kitten-1"]');
  await expect(row).toBeVisible();
  await expect(row).toContainText("子猫の見習い");
  await expect(row).toContainText(
    "子猫が手伝う。猫のミルク100%につき生産 +10%（ミルクは実績1つで4%）。",
  );
  await expect(row.locator("[data-effect]")).toHaveText(/^買うと \+[\d.]+\/秒$/);
  await row.getByRole("button", { name: /^子猫の見習いを.*で買う$/ }).click();
  await expect(row).toHaveCount(0);
  // ミルク n×4% × 0.10
  await expect(chips).toContainText(`子猫の手伝い +${Math.round(n * 0.4)}%`);
  await page.getByRole("tab", { name: "実績" }).click();
  await expect(page.locator("#hud-shop-body")).toContainText(`・猫のミルク ${n * 4}%`);
});

/** 「+1,234/秒」「買うと +3.00/秒」の数（万より小さいもの）。 */
const perSec = (text: string) => Number(/\+([\d.,]+)\/秒/.exec(text)![1]!.replaceAll(",", ""));

test("a row's 「買うと +X/秒」 is what buying it adds to the income; unaffordable rows say how long", async ({
  page,
}) => {
  await bootWith(page, (s) => {
    quiet(s);
    s.cat.mood = 0; // 猫のボーナスで途中から収入が変わらないように
    s.money = 1e6;
    buyMachines(s, CONTENT, "drill", "topsoil", 3); // 3
    buyMachines(s, CONTENT, "belt", "topsoil", 2); // 6
    buyMachines(s, CONTENT, "ship-depot", "surface", 2); // 12
    s.money = 30;
    checkAchievements(s, CONTENT); // 開いてすぐ実績で収入が変わらないように
  });
  const income = page.locator(".hud-resources .money .sub");
  await expect(income).toHaveText(/^\+3\.\d\d\/秒$/);
  const before = perSec((await income.textContent())!);
  const drill = page.locator('.hud-row[data-machine="drill"]');
  const effect = drill.locator("[data-effect]");
  await expect(effect).toHaveText(/^買うと \+[\d.]+\/秒$/);
  const gain = perSec((await effect.textContent())!);
  expect(gain).toBeGreaterThan(0);
  // ベルトはまだ要らない：わけを出す。まだ買えないので「あと◯秒」
  const belt = page.locator('.hud-row[data-machine="belt"]');
  await expect(belt.locator("[data-effect]")).toHaveText("いまは採掘がボトルネック");
  await expect(belt.getByRole("button", { name: /^ベルトコンベアを.*で買う$/ })).toBeDisabled();
  await expect(belt.locator(".price .wait")).toHaveText(/^あと\d+秒$/);

  await drill.getByRole("button", { name: /^採掘ドリルを.*で買う$/ }).click();
  await expect(income).not.toHaveText(/^\+3\.\d\d\/秒$/);
  const after = perSec((await income.textContent())!);
  // 表示の切り捨てと、実績の特典（全体 +1%）が増えても「だいたい X」
  expect(after - before).toBeGreaterThanOrEqual(gain * 0.97);
  expect(after - before).toBeLessThanOrEqual(gain * 1.05);
});

test("a new game starts at ×1 even if ×100 was chosen before", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ugf.ui.buyAmount", "100"));
  await page.goto("/");
  await expect(page.getByTestId("money")).toBeVisible();
  await expect(page.getByRole("button", { name: "×1", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: /^採掘ドリルを15 Gで買う$/ })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the chip opens the sheet on the achievement tab; five tabs and the amounts fit", async ({
    page,
  }) => {
    await bootWith(page, (s) => {
      quiet(s);
      s.achievements = ["earn-1k"];
    });
    // チップは小さく見えても、押せる範囲は縦 44px 以上
    const chip = page.getByRole("button", { name: "実績 +1%" });
    const hitRows = await chip.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      let n = 0;
      for (let y = Math.floor(r.top) - 40; y <= Math.ceil(r.bottom) + 40; y++) {
        const hit = document.elementFromPoint(x, y);
        if (hit && el.contains(hit)) n++;
      }
      return n;
    });
    expect(hitRows).toBeGreaterThanOrEqual(44);
    await chip.tap();
    await expect(page.getByRole("tab", { name: "実績" })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#hud-shop-body")).toContainText(
      `実績 1/${CONTENT.achievements.length}`,
    );
    for (const name of ["機械", "効果", "猫", "転生", "実績"]) {
      const tab = (await page.getByRole("tab", { name }).boundingBox())!;
      expect(tab.x + tab.width, name).toBeLessThanOrEqual(390);
      expect(tab.height, name).toBeGreaterThanOrEqual(44);
    }
    await page.getByRole("tab", { name: "機械" }).tap();
    const amounts = page.getByRole("group", { name: "まとめ買い" });
    for (const name of ["×1", "×10", "×100", "最大"]) {
      const b = (await amounts.getByRole("button", { name, exact: true }).boundingBox())!;
      expect(b.x + b.width, name).toBeLessThanOrEqual(390);
      expect(b.height, name).toBeGreaterThanOrEqual(44);
    }
  });
});
