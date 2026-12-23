import { CONTENT } from "../../src/content";
import { checkAchievements } from "../../src/core/achievements";
import {
  boot,
  bootWith,
  buyButton,
  expect,
  expectTouchTarget,
  gameState,
  incomeText,
  PHONE,
  place,
  reload,
  shopRow,
  shownRate,
  steady,
  test,
} from "./helpers";
import { boxOf, center, machineBox, scrollMap } from "./map-helpers";

// ショップ：実績の一覧（チップから開く）、機械のまとめ買い、層専用の機械。

/** はじめて遊ぶ人に見せる実績の数（エンドコンテンツの実績は、そろうまで出さない）。 */
const SHOWN_ACHIEVEMENTS = CONTENT.achievements.filter((a) => !a.requires).length;

test("the achievement chip opens the achievement tab with every achievement and its reward", async ({
  page,
}) => {
  await bootWith(page, (s) => {
    s.achievements = ["earn-1k", "depth-50", "clicks-1"];
    s.earnedAllTime = 5_000;
    s.depth = 60;
    s.stats.clicks = 40;
  });
  await expect(page.getByRole("tab", { name: "機械" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "実績 +3%" }).click();
  await expect(page.getByRole("tab", { name: "実績" })).toHaveAttribute("aria-selected", "true");
  const body = page.locator("#hud-shop-body");
  await expect(body).toContainText(
    `実績 3/${SHOWN_ACHIEVEMENTS}・1つにつき全体の生産 +1%（いま +3%）`,
  );
  await expect(body.locator("[data-ach]")).toHaveCount(SHOWN_ACHIEVEMENTS);
  const got = body.locator('[data-ach="depth-50"]');
  await expect(got).toContainText("岩盤が見えた");
  await expect(got).toContainText("達成");
  // まだのものも条件を見せ、数で測れるものは進み具合も
  const next = body.locator('[data-ach="clicks-100"]');
  await expect(next).toContainText("腕ならし");
  await expect(next).toContainText("100回クリックする。");
  await expect(next).toContainText("40/100回");
});

test("the achievement tab starts with the play and away records, and time away is added (Ruling BC)", async ({
  page,
}) => {
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  await bootWith(page, (s) => {
    s.achievements = ["earn-1k"];
    // 2時間と30秒前に閉じた工場（開くと留守の分が足される）
    s.now -= 2 * HOUR + 30_000;
    s.savedAt = s.now;
    Object.assign(s.stats, {
      playMs: 26 * HOUR + 3 * MIN + 1_000,
      awayMs: 10 * HOUR,
      awayLongestMs: HOUR,
      awayEarned: 0,
      runPlayMs: 20_000,
      runAwayMs: 0,
    });
  });
  await page.getByRole("button", { name: "受け取る" }).click();
  await page.getByRole("tab", { name: "実績" }).click();
  const body = page.locator("#hud-shop-body");
  const records = body.locator(".hud-records");
  await expect(records.getByRole("heading", { name: "記録" })).toBeVisible();
  // 実績の一覧より上
  const list = await boxOf(body.locator(".hud-ach-head"));
  expect((await boxOf(records)).y).toBeLessThan(list.y);
  const row = (id: string) => records.locator(`[data-record="${id}"]`);
  await expect(row("play")).toHaveText(/プレイ時間\s*26時間3分/);
  await expect(row("away")).toHaveText(/放置時間\s*12時間0分/);
  await expect(row("awayLongest")).toHaveText(/いちばん長い放置\s*2時間0分/);
  await expect(row("runPlay")).toHaveText(/この移転のプレイ時間\s*1分未満/);
  await expect(row("runAway")).toHaveText(/この移転の放置時間\s*2時間0分/);
  await expect(row("awayEarned")).toHaveText(/放置中の稼ぎ\s*0 G/);
});

test("buying ×10 adds ten machines and takes the total shown on the button", async ({ page }) => {
  await bootWith(page, (s) => {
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

  const before = await gameState(page);
  await buy.click();
  await expect(shopRow(page, "drill")).toContainText("採掘ドリル×10");
  const after = await gameState(page);
  expect(before.money - after.money).toBe(total);
  expect(after.machines.filter((m) => m.type === "drill")).toHaveLength(10);

  // 選んだ数はこの端末に残る
  await reload(page);
  await expect(page.getByRole("button", { name: "×10", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("a machine for another layer is listed but not for sale; its button switches the layer", async ({
  page,
}) => {
  await bootWith(page, (s) => {
    s.depth = 900;
    s.money = 1e15;
  });
  const layers = page.getByRole("group", { name: "置く層" });
  await layers.getByRole("button", { name: "表土" }).click();
  await expect(layers.getByRole("button", { name: "表土" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const row = shopRow(page, "gen-geo");
  await expect(row).toContainText("マグマ層専用（マグマの熱を使う）");
  const buy = buyButton(page, "地熱発電機");
  await expect(buy).toHaveCount(0);
  // 石炭発電機はどこにでも置ける
  await expect(buyButton(page, "石炭発電機")).toBeEnabled();

  await row.getByRole("button", { name: "置く層をマグマ層にする" }).click();
  await expect(layers.getByRole("button", { name: "マグマ層" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(buy).toBeEnabled();
  await buy.click();
  const bought = (await gameState(page)).machines.filter((m) => m.type === "gen-geo");
  expect(bought.map((m) => m.layer)).toEqual(["magma"]);
});

test("with five achievements the kitten upgrade is for sale; buying it shows the 子猫の手伝い chip", async ({
  page,
}) => {
  let n = 0;
  await bootWith(page, (s) => {
    s.depth = 60;
    s.stats.clicks = 40;
    s.earnedAllTime = 5_000;
    s.money = 60_000;
    s.upgrades = ["drill-1"]; // 「はじめての強化」は先に（子猫を買っても実績が増えないように）
    place(s, ["drill", "topsoil", 2], ["belt", "topsoil", 1], ["ship-depot", "surface", 1]);
    checkAchievements(s, CONTENT); // 開いてすぐ実績が増えてミルクが変わらないように
    n = s.achievements.length;
  });
  expect(n).toBe(5);
  const chips = page.getByRole("list", { name: "発動中の効果" });
  await expect(chips).not.toContainText("子猫の手伝い");
  await page.getByRole("tab", { name: "効果" }).click();
  const row = shopRow(page, "kitten-1");
  await expect(row).toBeVisible();
  await expect(row).toContainText("子猫の見習い");
  await expect(row).toContainText(
    "子猫が手伝う。猫のミルク100%につき生産 +10%（ミルクは実績1つで4%）。",
  );
  await expect(row.locator("[data-effect]")).toHaveText(/^買うと \+[\d.]+\/秒$/);
  await buyButton(row, "子猫の見習い").click();
  await expect(row).toHaveCount(0);
  // ミルク n×4% × 0.10
  await expect(chips).toContainText(`子猫の手伝い +${Math.round(n * 0.4)}%`);
  await page.getByRole("tab", { name: "実績" }).click();
  await expect(page.locator("#hud-shop-body")).toContainText(`・猫のミルク ${n * 4}%`);
});

test("a row's 「買うと +X/秒」 is what buying it adds to the income; unaffordable rows say how long", async ({
  page,
}) => {
  await bootWith(page, (s) => {
    s.money = 30;
    // 1秒に：採掘 3、運搬 6、出荷 12
    place(s, ["drill", "topsoil", 3], ["belt", "topsoil", 2], ["ship-depot", "surface", 2]);
    steady(s);
  });
  const income = incomeText(page);
  await expect(income).toHaveText(/^\+3\.\d\d\/秒$/);
  const before = await shownRate(income);
  const drill = shopRow(page, "drill");
  const effect = drill.locator("[data-effect]");
  await expect(effect).toHaveText(/^買うと \+[\d.]+\/秒$/);
  const gain = await shownRate(effect);
  expect(gain).toBeGreaterThan(0);
  // ベルトはまだ要らない：わけを出す。まだ買えないので「あと◯秒」
  const belt = shopRow(page, "belt");
  await expect(belt.locator("[data-effect]")).toHaveText("いまは採掘がボトルネック");
  await expect(buyButton(belt, "ベルトコンベア")).toBeDisabled();
  await expect(belt.locator(".price .wait")).toHaveText(/^あと\d+秒$/);

  await buyButton(drill, "採掘ドリル").click();
  await expect(income).not.toHaveText(/^\+3\.\d\d\/秒$/);
  const after = await shownRate(income);
  // 表示の切り捨てと、実績の特典（全体 +1%）が増えても「だいたい X」
  expect(after - before).toBeGreaterThanOrEqual(gain * 0.97);
  expect(after - before).toBeLessThanOrEqual(gain * 1.05);
});

test("twelve belts in a layer can be merged: fewer machines drawn, the card says 改良型", async ({
  page,
}) => {
  await bootWith(page, (s) => {
    s.money = 1e7;
    // 運搬が詰まっている：ドリル 40/秒、ベルト 36/秒、出荷 60/秒
    place(s, ["drill", "topsoil", 40], ["belt", "topsoil", 12], ["ship-depot", "surface", 10]);
    checkAchievements(s, CONTENT);
  });
  const row = shopRow(page, "belt");
  await expect(row).toContainText("ベルトコンベア×12");
  const merge = page.getByRole("button", {
    name: /^ベルトコンベアを改良型にまとめる（10台→1台）（1回・.* G）$/,
  });
  await expect(merge).toBeEnabled();
  const mergeRow = page.locator('[data-merge="belt:2"]');
  await expect(mergeRow).toContainText("改良型にまとめる（10台→1台）");
  await expect(mergeRow.locator("[data-effect]")).toHaveText(/^まとめると \+[\d.,]+\/秒$/);
  const drawn = () => page.evaluate(() => window.__ugf!.layout().slots.size);
  const before = await drawn();
  await merge.click();
  await expect.poll(drawn).toBe(before - 9);
  // 台数分はそのまま、10台以上のティア1がもう無いのでボタンは消える
  await expect(row).toContainText("ベルトコンベア×12");
  await expect(mergeRow).toHaveCount(0);
  const belts = (await gameState(page)).machines.filter((m) => m.type === "belt");
  expect(belts.map((m) => m.tier ?? 1).sort((a, b) => a - b)).toEqual([1, 1, 2]);

  // まとめた機械を画面の真ん中に出してカーソルを合わせると、説明に「改良型・10台分」
  await scrollMap(page, await machineBox(page, "belt", 2), 400);
  const p = center(await machineBox(page, "belt", 2));
  await page.mouse.move(p.x, p.y);
  const card = page.getByTestId("machine-info");
  await expect(card).toBeVisible();
  await expect(card).toContainText("ベルトコンベア");
  await expect(card).toContainText("改良型・10台分");
  await expect(card).toContainText("この層に 12台");
});

test("a new game starts at ×1 even if ×100 was chosen before", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("ugf.ui.buyAmount", "100"));
  await boot(page);
  await expect(page.getByRole("button", { name: "×1", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: /^採掘ドリルを15 Gで買う$/ })).toBeVisible();
});

test.describe("on a phone", () => {
  test.use(PHONE);

  test("the chip opens the sheet on the achievement tab; five tabs and the amounts fit", async ({
    page,
  }) => {
    await bootWith(page, (s) => {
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
    await expect(page.locator("#hud-shop-body")).toContainText(`実績 1/${SHOWN_ACHIEVEMENTS}`);
    for (const name of ["機械", "効果", "猫", "転生", "実績"]) {
      await expectTouchTarget(page.getByRole("tab", { name }), name);
    }
    await page.getByRole("tab", { name: "機械" }).tap();
    const amounts = page.getByRole("group", { name: "まとめ買い" });
    for (const name of ["×1", "×10", "×100", "最大"]) {
      await expectTouchTarget(amounts.getByRole("button", { name, exact: true }), name);
    }
    // 速さの単位（/秒 と /時）も同じ大きさで押せ、押すと掘削機の行の単位が変わる
    const units = page.getByRole("group", { name: "速さの単位" });
    const perSecond = units.getByRole("button", { name: "/秒", exact: true });
    const perHour = units.getByRole("button", { name: "/時", exact: true });
    await expectTouchTarget(perSecond, "/秒");
    await expectTouchTarget(perHour, "/時");
    await expect(perSecond).toHaveAttribute("aria-pressed", "true");
    await perHour.tap();
    await expect(perHour).toHaveAttribute("aria-pressed", "true");
  });

  test("past 50 m the six tabs (with 地底) fit the phone and each one can be tapped", async ({
    page,
  }) => {
    await bootWith(page, (s) => {
      s.depth = 60;
    });
    const names = ["機械", "効果", "猫", "転生", "実績", "地底"];
    await expect(page.getByRole("tab")).toHaveCount(names.length);
    expect(await page.getByRole("tab").allInnerTexts()).toEqual(names);
    for (const name of names) {
      const tab = page.getByRole("tab", { name });
      await expectTouchTarget(tab, name);
      // 真ん中を押すと、そのタブに当たる（ほかのものに隠れていない）
      const hit = await tab.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!at && el.contains(at);
      });
      expect(hit, name).toBe(true);
      await tab.tap();
      await expect(tab, name).toHaveAttribute("aria-selected", "true");
      await expect(page.locator(".hud-shop"), name).toHaveClass(/\bopen\b/);
    }
    await expect(page.locator("#hud-shop-body")).toContainText("ワームの巣穴");
    // シートを閉じる ▾ はタブの並びの中にあるが、タブではない：←→ でタブは動かない
    await page.getByRole("button", { name: "ショップを閉じる" }).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Home");
    await expect(page.getByRole("tab", { name: "地底" })).toHaveAttribute("aria-selected", "true");
  });

  test("in the second run the seven tabs (with 都市) fit the phone and each one can be tapped", async ({
    page,
  }) => {
    await bootWith(page, (s) => {
      s.depth = 60;
      s.stats.relocations = 1;
    });
    const names = ["機械", "効果", "猫", "転生", "都市", "実績", "地底"];
    await expect(page.getByRole("tab")).toHaveCount(names.length);
    expect(await page.getByRole("tab").allInnerTexts()).toEqual(names);
    for (const name of names) {
      const tab = page.getByRole("tab", { name });
      await expectTouchTarget(tab, name);
      await tab.tap();
      await expect(tab, name).toHaveAttribute("aria-selected", "true");
    }
    await page.getByRole("tab", { name: "都市" }).tap();
    for (const id of ["10", "50", "all"]) {
      await expectTouchTarget(page.locator(`[data-city-pour="${id}"]`), id);
    }
  });
});

test("a digger row shows its dig rate per second and the time saved to the next layer", async ({
  page,
}) => {
  // 掘削機を1台持たせる：速さ 0 だと「→」は出ない（あと◯だけ）。
  await bootWith(page, (s) => {
    s.money = 1_000_000;
    s.earnedAllTime = 1_000_000;
    place(s, ["digger", "frontier", 1]);
  });
  const row = shopRow(page, "digger");
  await expect(row).toBeVisible();
  await expect(row.locator("[data-effect]")).toHaveText(/^深さ \+[\d.]+(m|cm|mm)\/秒$/);
  await expect(row.locator("[data-saved]")).toHaveText(/まで あと.+→.+/);
});
