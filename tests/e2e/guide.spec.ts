import { GUIDE_STEPS } from "../../src/core/guide";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import {
  boot,
  buyNow,
  expect,
  gameState,
  openSaveMenu,
  PHONE,
  place,
  reload,
  seedSave,
  shopRow,
  test,
} from "./helpers";
import {
  bottom,
  boxOf,
  center,
  digFaceBox,
  expectMapAt,
  machineBox,
  overlap,
  right,
  scrollMap,
} from "./map-helpers";

// はじめての案内（「次にやること」）：止めない一行。状態で進み、×で隠せて、隠したことは再読み込みでも残る。

const STEPS = GUIDE_STEPS.length;

test("a fresh game shows step 1; digging moves it to step 2 and points at the drill", async ({
  page,
}) => {
  await boot(page);
  const guide = page.getByTestId("guide");
  await expect(guide).toBeVisible();
  await expect(guide).toContainText(`次にやること 1/${STEPS}`);
  await expect(guide).toContainText("掘削面をクリックして掘ろう");
  // 掘削面・猫・ショップと重ならない
  const g = await boxOf(guide);
  const face = await digFaceBox(page);
  expect(overlap(g, face)).toBe(false);
  expect(overlap(g, await boxOf(page.getByRole("region", { name: "猫" })))).toBe(false);
  const shop = page.getByRole("complementary", { name: "ショップ" });
  expect(overlap(g, await boxOf(shop))).toBe(false);

  const p = center(face);
  await page.mouse.click(p.x, p.y);
  await expect(guide).toContainText(`次にやること 2/${STEPS}`);
  await expect(guide).toContainText("右のショップで採掘ドリルを買おう");
  // ショップの採掘ドリルの行がそっと光る（ほかの行は光らない）
  await expect(shopRow(page, "drill")).toHaveClass(/guide-target/);
  await expect(page.locator(".hud-row.guide-target")).toHaveCount(1);
});

test("the guide pill lets the pointer through to the map; only its × catches it", async ({
  page,
}) => {
  await boot(page);
  // 最前線を下げておく（案内は掘削面とその上の掘る案内に重なると掘削面の下へずれるので、離しておく）
  await buyNow(page, { money: 1000, depth: 40 }, ["drill", "topsoil", 1]);
  const guide = page.getByTestId("guide");
  const pill = await boxOf(guide);
  const close = await boxOf(page.getByRole("button", { name: "ガイドを隠す" }));
  // 採掘ドリルが案内の帯の文字の下に来るよう、地図を動かす
  await scrollMap(page, await machineBox(page, "drill"), center(pill).y);
  const p = center(await machineBox(page, "drill"));
  // ドリルは帯の中（×の外）にある
  expect(p.x).toBeGreaterThan(pill.x);
  expect(p.x).toBeLessThan(close.x);
  expect(p.y).toBeGreaterThan(pill.y);
  expect(p.y).toBeLessThan(bottom(pill));
  await expect(guide).toBeVisible();
  await expectMapAt(page, p);
  await page.mouse.move(p.x, p.y);
  const card = page.getByTestId("machine-info");
  await expect(card).toBeVisible();
  await expect(card).toContainText("採掘ドリル");
  // ×はボタンとしてポインタを受ける
  expect(
    await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("button")?.getAttribute("aria-label"),
      center(close),
    ),
  ).toBe("ガイドを隠す");
});

test("hiding the guide survives a reload, and 「ガイドを表示」 brings it back", async ({
  page,
}) => {
  await boot(page);
  const guide = page.getByTestId("guide");
  await expect(guide).toBeVisible();
  await page.getByRole("button", { name: "ガイドを隠す" }).click();
  await expect(guide).toHaveCount(0);

  await reload(page);
  // 起動直後のしばらくのあいだも出てこない
  await page.waitForTimeout(500);
  await expect(guide).toHaveCount(0);

  const menu = await openSaveMenu(page);
  await menu.getByRole("button", { name: "ガイドを表示" }).click();
  await expect(menu).toBeHidden();
  await expect(guide).toBeVisible();
  await expect(guide).toContainText(`次にやること 1/${STEPS}`);
  // 出しているあいだは、メニューに「ガイドを表示」は無い
  await openSaveMenu(page);
  await expect(menu.getByRole("button", { name: "ガイドを表示" })).toHaveCount(0);
});

test("a save from before the guide that is past every step shows no guide", async ({ page }) => {
  const s = newGame(Date.now());
  s.money = 5_000;
  s.depth = 60;
  s.stats.clicks = 30;
  s.cat.lastFedAt = s.now - 60_000;
  place(
    s,
    ["drill", "topsoil", 1],
    ["belt", "topsoil", 1],
    ["ship-depot", "surface", 1],
    ["digger", "frontier", 1],
    ["smelter", "topsoil", 1],
  );
  // 案内の欄が無い（この機能より前の）セーブ
  const old: Partial<GameState> = { ...s };
  delete old.guide;
  await seedSave(page, encode(old as GameState, s.now));
  await boot(page);
  expect((await gameState(page)).depth).toBeGreaterThanOrEqual(60);
  await page.waitForTimeout(500);
  await expect(page.getByTestId("guide")).toHaveCount(0);
  await expect(page.locator(".guide-target")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use(PHONE);

  test("the guide fits without covering the dig face or the sheet", async ({ page }) => {
    await boot(page);
    const guide = page.getByTestId("guide");
    await expect(guide).toBeVisible();
    await expect(guide).toContainText("掘削面をタップして掘ろう");
    const g = await boxOf(guide);
    expect(g.x).toBeGreaterThanOrEqual(0);
    expect(right(g)).toBeLessThanOrEqual(PHONE.viewport.width);
    const face = await digFaceBox(page);
    expect(overlap(g, face)).toBe(false);
    const shop = page.getByRole("complementary", { name: "ショップ" });
    expect(overlap(g, await boxOf(shop))).toBe(false);

    const p = center(face);
    await page.touchscreen.tap(p.x, p.y);
    await expect(guide).toContainText("下のショップで採掘ドリルを買おう");
    // シートが閉じているので、「機械」のタブが光る
    await expect(page.getByRole("tab", { name: "機械" })).toHaveClass(/guide-target/);
  });
});

test("the whole guide can be read again from 「その他」, hidden or not (play-test)", async ({
  page,
}) => {
  await boot(page);
  await page.getByRole("button", { name: "ガイドを隠す" }).click();
  await expect(page.getByTestId("guide")).toHaveCount(0);

  const menu = await openSaveMenu(page);
  await menu.getByRole("button", { name: "遊び方のガイドを見る" }).click();
  const review = page.getByRole("dialog", { name: "遊び方のガイド" });
  await expect(review).toBeVisible();
  const rows = review.getByTestId("guide-review").locator("li");
  await expect(rows).toHaveCount(STEPS);
  await expect(rows.first()).toContainText("掘削面をクリックして掘ろう");
  await expect(rows.first()).toContainText("いまここ");
  // 隠しているときは、ここからも帯を出し直せる
  await review.getByRole("button", { name: "ガイドを表示" }).click();
  await expect(review).toBeHidden();
  await expect(page.getByTestId("guide")).toBeVisible();
});

test("the guide pill moves below the dig face instead of vanishing", async ({ page }) => {
  await boot(page);
  const guide = page.getByTestId("guide");
  await expect(guide).toBeVisible();
  const pill = await boxOf(guide);
  // 掘削面が案内の帯の高さに来るよう、地図を動かす
  await scrollMap(page, await digFaceBox(page), center(pill).y);
  await expect(guide).toBeVisible();
  await expect.poll(async () => overlap(await boxOf(guide), await digFaceBox(page))).toBe(false);
});

test("the guide pill comes to rest when the dig face only just touches it", async ({ page }) => {
  await boot(page);
  const guide = page.getByTestId("guide");
  await expect(guide).toBeVisible();
  const pill = await boxOf(guide);
  // 掘削面の上の「ここをクリックして掘る」の行（40px）が、帯の下端に少しだけ重なるところへ地図を動かす。
  // 帯は一度だけよけて止まる（以前は、ずらすのと戻すのを繰り返して揺れ続けることがあった）
  for (const touch of [3, 8, 13]) {
    const face = await digFaceBox(page);
    await scrollMap(page, face, bottom(pill) + 40 - touch + center(face).y - face.y);
    await page.waitForTimeout(400);
    const moves = await guide.evaluate(async (el) => {
      let n = 0;
      const watch = new MutationObserver((list) => (n += list.length));
      watch.observe(el, { attributes: true, attributeFilter: ["style"] });
      await new Promise((ok) => setTimeout(ok, 600));
      watch.disconnect();
      return n;
    });
    expect(moves, `${touch}px 重なるとき、帯が動いた回数`).toBe(0);
    expect(overlap(await boxOf(guide), await digFaceBox(page))).toBe(false);
  }
});
