import { expect, test, type Locator, type Page } from "@playwright/test";
import { newGame } from "../../src/core/state";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// はじめての案内（「次にやること」）：止めない一行。状態で進み、×で隠せて、隠したことは再読み込みでも残る。

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

async function boot(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("money")).toBeVisible();
  await page.waitForFunction(() => !!window.__ugf?.map);
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** 掘削面の画面上の四角。 */
async function faceBox(page: Page): Promise<Box> {
  return page.evaluate(() => {
    const u = window.__ugf!;
    const f = u.layout().digFace;
    const a = u.toScreen(f);
    const b = u.toScreen({ x: f.x + f.w, y: f.y + f.h });
    return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
  });
}

async function boxOf(l: Locator): Promise<Box> {
  const b = await l.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}

test("a fresh game shows step 1; digging moves it to step 2 and points at the drill", async ({
  page,
}) => {
  await boot(page);
  const guide = page.getByTestId("guide");
  await expect(guide).toBeVisible();
  await expect(guide).toContainText("次にやること 1/8");
  await expect(guide).toContainText("掘削面をクリックして掘ろう");
  // 掘削面・猫・お知らせの場所と重ならない
  const g = await boxOf(guide);
  expect(overlap(g, await faceBox(page))).toBe(false);
  expect(overlap(g, await boxOf(page.getByRole("region", { name: "猫" })))).toBe(false);
  expect(overlap(g, await boxOf(page.getByRole("complementary", { name: "ショップ" })))).toBe(
    false,
  );

  const f = await faceBox(page);
  await page.mouse.click(f.x + f.width / 2, f.y + f.height / 2);
  await expect(guide).toContainText("次にやること 2/8");
  await expect(guide).toContainText("右のショップで採掘ドリルを買おう");
  // ショップの採掘ドリルの行がそっと光る（ほかの行は光らない）
  const drillRow = page.locator(".hud-row", {
    has: page.getByRole("button", { name: /^採掘ドリルを.*で買う$/ }),
  });
  await expect(drillRow).toHaveClass(/guide-target/);
  await expect(page.locator(".hud-row.guide-target")).toHaveCount(1);
});

test("the guide pill lets the pointer through to the map; only its × catches it", async ({
  page,
}) => {
  await boot(page);
  await page.evaluate(() => {
    const { game } = window.__ugf!;
    game.state.money = 1000;
    // 最前線を下げておく（案内は掘削面とその上の掘る案内に重なると掘削面の下へずれるので、離しておく）
    game.state.depth = 40;
    game.buyMachine("drill", "topsoil");
  });
  const guide = page.getByTestId("guide");
  const pill = await boxOf(guide);
  const close = await boxOf(page.getByRole("button", { name: "ガイドを隠す" }));
  // 採掘ドリルが案内の帯の文字の下に来るよう、カメラを下げる（表土の中なので 50 m / 384 px）
  await page.evaluate(
    (targetY) => {
      const u = window.__ugf!;
      const m = u.game.state.machines.find((x) => x.type === "drill")!;
      const r = u.layout().slots.get(m.id)!;
      const cam = u.map.camera();
      const camY = r.y + r.h / 2 - (targetY - innerHeight / 2) / cam.zoom;
      u.map.jumpToDepth(((camY - 192) / 384) * 50);
    },
    pill.y + pill.height / 2,
  );
  const p = await page.evaluate(() => {
    const u = window.__ugf!;
    const m = u.game.state.machines.find((x) => x.type === "drill")!;
    const r = u.layout().slots.get(m.id)!;
    return u.toScreen({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  });
  // ドリルは帯の中（×の外）にある
  expect(p.x).toBeGreaterThan(pill.x);
  expect(p.x).toBeLessThan(close.x);
  expect(p.y).toBeGreaterThan(pill.y);
  expect(p.y).toBeLessThan(pill.y + pill.height);
  await expect(guide).toBeVisible();
  expect(
    await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? null, p),
  ).toBe("CANVAS");
  await page.mouse.move(p.x, p.y);
  const card = page.getByTestId("machine-info");
  await expect(card).toBeVisible();
  await expect(card).toContainText("採掘ドリル");
  // ×はボタンとしてポインタを受ける
  expect(
    await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("button")?.getAttribute("aria-label"),
      { x: close.x + close.width / 2, y: close.y + close.height / 2 },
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

  await page.reload();
  await boot(page);
  // 起動直後のしばらくのあいだも出てこない
  await page.waitForTimeout(500);
  await expect(guide).toHaveCount(0);

  await page.getByRole("button", { name: "セーブのその他の操作" }).click();
  const menu = page.getByRole("dialog", { name: "セーブのその他の操作" });
  await menu.getByRole("button", { name: "ガイドを表示" }).click();
  await expect(menu).toBeHidden();
  await expect(guide).toBeVisible();
  await expect(guide).toContainText("次にやること 1/8");
  // 出しているあいだは、メニューに「ガイドを表示」は無い
  await page.getByRole("button", { name: "セーブのその他の操作" }).click();
  await expect(menu.getByRole("button", { name: "ガイドを表示" })).toHaveCount(0);
});

test("a save from before the guide that is past every step shows no guide", async ({ page }) => {
  const s = newGame(Date.now());
  s.money = 5_000;
  s.depth = 60;
  s.stats.clicks = 30;
  s.cat.lastFedAt = s.now - 60_000;
  for (const [type, layer] of [
    ["drill", "topsoil"],
    ["belt", "topsoil"],
    ["ship-depot", "surface"],
    ["digger", "frontier"],
    ["smelter", "topsoil"],
  ] as const)
    s.machines.push({ id: s.nextMachineId++, type, layer, slot: 0 });
  // 案内の欄が無い（この機能より前の）セーブ
  const old: Record<string, unknown> = { ...s };
  delete old.guide;
  const text = encode(old as unknown as typeof s, s.now);
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem(key!, value!);
      sessionStorage.setItem("seeded", "1");
    },
    [MAIN_SAVE_KEY, text],
  );
  await boot(page);
  expect(await page.evaluate(() => window.__ugf!.game.state.depth)).toBeGreaterThanOrEqual(60);
  await page.waitForTimeout(500);
  await expect(page.getByTestId("guide")).toHaveCount(0);
  await expect(page.locator(".guide-target")).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the guide fits without covering the dig face or the sheet", async ({ page }) => {
    await boot(page);
    const guide = page.getByTestId("guide");
    await expect(guide).toBeVisible();
    await expect(guide).toContainText("掘削面をタップして掘ろう");
    const g = await boxOf(guide);
    expect(g.x).toBeGreaterThanOrEqual(0);
    expect(g.x + g.width).toBeLessThanOrEqual(390);
    expect(overlap(g, await faceBox(page))).toBe(false);
    expect(overlap(g, await boxOf(page.getByRole("complementary", { name: "ショップ" })))).toBe(
      false,
    );

    const f = await faceBox(page);
    await page.touchscreen.tap(f.x + f.width / 2, f.y + f.height / 2);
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

  await page.getByRole("button", { name: "セーブのその他の操作" }).click();
  await page
    .getByRole("dialog", { name: "セーブのその他の操作" })
    .getByRole("button", { name: "遊び方のガイドを見る" })
    .click();
  const review = page.getByRole("dialog", { name: "遊び方のガイド" });
  await expect(review).toBeVisible();
  const rows = review.getByTestId("guide-review").locator("li");
  await expect(rows).toHaveCount(8);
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
  // 掘削面が案内の帯の高さに来るよう、カメラを動かす
  await page.evaluate(
    (targetY) => {
      const u = window.__ugf!;
      const f = u.layout().digFace;
      const cam = u.map.camera();
      const camY = f.y + f.h / 2 - (targetY - innerHeight / 2) / cam.zoom;
      u.map.jumpToDepth(((camY - 192) / 384) * 50);
    },
    pill.y + pill.height / 2,
  );
  await expect(guide).toBeVisible();
  await expect.poll(async () => overlap(await boxOf(guide), await faceBox(page))).toBe(false);
});
