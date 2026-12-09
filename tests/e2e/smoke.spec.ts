import { expect, test, type Page } from "@playwright/test";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 通しテスト：本番ビルド（vp build → vp preview）を実際のブラウザで動かす。
// マップ（canvas）の中の位置だけは、main.ts が置く小さなデバッグ用の窓口 window.__ugf から求める。

interface Pt {
  x: number;
  y: number;
}
interface Rect extends Pt {
  w: number;
  h: number;
}

// Google Fonts には頼らない（届かない環境でも、代わりの字体で動くこと）
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

async function boot(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("money")).toBeVisible();
  await page.waitForFunction(() => !!window.__ugf?.map);
}

async function money(page: Page): Promise<number> {
  return page.evaluate(() => window.__ugf!.game.state.money);
}

/** 最前線の掘削面の中心（画面座標）。そこがマップの canvas であることも確かめる。 */
async function facePoint(page: Page): Promise<Pt> {
  await page.getByRole("button", { name: "採掘場へ移動" }).click();
  const p = await page.evaluate(() => {
    const u = window.__ugf!;
    const f = u.layout().digFace;
    return u.toScreen({ x: f.x + f.w / 2, y: f.y + f.h / 2 });
  });
  const hit = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? null,
    p,
  );
  expect(hit).toBe("CANVAS");
  return p;
}

async function digTimes(page: Page, n: number): Promise<void> {
  const p = await facePoint(page);
  for (let i = 0; i < n; i++) await page.mouse.click(p.x, p.y);
}

/** 画面全体のスクリーンショットから、矩形の部分の画素を取り出す（PNG はページの 2D canvas で読む）。 */
async function crop(page: Page, png: Buffer, r: Rect): Promise<number[]> {
  return page.evaluate(
    async ({ b64, r }) => {
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const bmp = await createImageBitmap(blob);
      const ctx = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      return Array.from(ctx.getImageData(r.x, r.y, r.w, r.h).data);
    },
    { b64: png.toString("base64"), r },
  );
}

test("boots in Japanese", async ({ page }) => {
  await boot(page);
  await expect(page).toHaveTitle("地下工場クリッカー");
  await expect(page.getByText("地下工場クリッカー", { exact: true })).toBeVisible();
  await expect(page.getByTestId("save-status")).toContainText("自動セーブ");
  await expect(page.getByRole("tab", { name: "機械" })).toBeVisible();
});

test("clicking the dig face earns money", async ({ page }) => {
  await boot(page);
  const shown = page.getByTestId("money");
  await expect(shown).toHaveText("0 G");
  // はじめは掘削面に案内が出ていて、一度掘ると消える
  const canvas = page.locator("#map canvas");
  await expect(canvas).toHaveAttribute("data-hint", "ここをクリックして掘る");
  await digTimes(page, 1);
  await expect(canvas).not.toHaveAttribute("data-hint");
  await digTimes(page, 4);
  expect(await money(page)).toBeGreaterThan(0);
  await expect(shown).not.toHaveText("0 G");
  expect(await page.evaluate(() => window.__ugf!.game.state.stats.clicks)).toBe(5);
});

test("buying a machine shows it on the map and in the shop count", async ({ page }) => {
  await boot(page);
  const buy = page.getByRole("button", { name: /^採掘ドリルを.*で買う$/ });
  await expect(buy).toBeDisabled();
  // 最初のドリル（15 G）が買えるまで掘る
  const p = await facePoint(page);
  for (let i = 0; i < 100 && (await buy.isDisabled()); i++) await page.mouse.click(p.x, p.y);
  await expect(buy).toBeEnabled();

  // 買う前の画面を撮っておく（このあとカメラは動かさない）
  const before = await page.screenshot();

  await buy.click();
  const row = page.locator(".hud-row", { has: buy });
  await expect(row).toContainText("採掘ドリル×1");

  // 地図の上にも置かれている：ドリルの配置の矩形が画面内（ショップの外）にあり、そこの画素が変わった
  const slot: Rect = await page.evaluate(() => {
    const u = window.__ugf!;
    const m = u.game.state.machines.find((x) => x.type === "drill")!;
    const r = u.layout().slots.get(m.id)!;
    const tl = u.toScreen(r);
    const br = u.toScreen({ x: r.x + r.w, y: r.y + r.h });
    return {
      x: Math.round(tl.x),
      y: Math.round(tl.y),
      w: Math.round(br.x - tl.x),
      h: Math.round(br.y - tl.y),
    };
  });
  const shop = (await page.getByRole("complementary", { name: "ショップ" }).boundingBox())!;
  expect(slot.x).toBeGreaterThanOrEqual(0);
  expect(slot.x + slot.w).toBeLessThan(shop.x);
  expect(slot.y).toBeGreaterThanOrEqual(0);
  expect(slot.y + slot.h).toBeLessThanOrEqual(800);
  await page.waitForTimeout(300);
  const after = await page.screenshot();
  expect(await crop(page, after, slot)).not.toEqual(await crop(page, before, slot));
});

test("hovering a machine shows what it is and what it acts on", async ({ page }) => {
  await boot(page);
  // ドリルを 1 台置く（掘ってお金を貯めるのは別のテストで見ているので、ここでは直接）
  await page.evaluate(() => {
    const { game } = window.__ugf!;
    game.state.money = 1000;
    game.buyMachine("drill", "topsoil");
  });
  const card = page.getByTestId("machine-info");
  await expect(card).toBeHidden();
  const p = await page.evaluate(() => {
    const u = window.__ugf!;
    const m = u.game.state.machines.find((x) => x.type === "drill")!;
    const r = u.layout().slots.get(m.id)!;
    return u.toScreen({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
  });
  // PC の幅では、世界の幅がまるごとショップの左に収まる（横に動かさなくても機械が見える）
  const shop = (await page.getByRole("complementary", { name: "ショップ" }).boundingBox())!;
  expect(p.x).toBeLessThan(shop.x);
  const right = await page.evaluate(
    () => window.__ugf!.toScreen({ x: window.__ugf!.layout().width, y: 0 }).x,
  );
  expect(right).toBeLessThan(shop.x);

  await page.mouse.move(p.x, p.y);
  await expect(card).toBeVisible();
  await expect(card).toContainText("採掘ドリル");
  await expect(card).toContainText("表土");
  await expect(card).toContainText("この層の鉱石を掘る → 運搬へ");
  await expect(card).toContainText("この層に 1台");
  // 何も無い空へ動かすと消える
  await page.mouse.move(p.x, 20);
  await expect(card).toBeHidden();
});

test("reload keeps progress", async ({ page }) => {
  await boot(page);
  await digTimes(page, 6);
  const earned = await money(page);
  expect(earned).toBeGreaterThan(0);
  expect(await page.evaluate((k) => localStorage.getItem(k), MAIN_SAVE_KEY)).toBeNull();

  // タブが隠れたら、自動セーブの間隔を待たずに保存する
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(await page.evaluate((k) => localStorage.getItem(k), MAIN_SAVE_KEY)).not.toBeNull();
  await expect(page.getByTestId("save-status")).toContainText("自動セーブ済み");
  const shown = await page.getByTestId("money").textContent();

  await page.reload();
  await boot(page);
  expect(await money(page)).toBeCloseTo(earned, 6);
  await expect(page.getByTestId("money")).toHaveText(shown!);
  expect(await page.evaluate(() => window.__ugf!.game.state.stats.clicks)).toBe(6);
});

test("exported save can be imported", async ({ page }) => {
  await boot(page);
  await digTimes(page, 4);
  const saved = await money(page);

  await page.getByRole("button", { name: "セーブを書き出す" }).click();
  const exported = await page
    .getByRole("dialog", { name: "セーブを書き出す" })
    .getByRole("textbox")
    .inputValue();
  expect(exported.length).toBeGreaterThan(20);
  await page.getByRole("button", { name: "閉じる" }).click();

  await digTimes(page, 5);
  expect(await money(page)).toBeGreaterThan(saved);

  await page.getByRole("button", { name: "読み込む", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "セーブを読み込む" });
  await dialog.getByRole("textbox").fill(exported);
  await dialog.getByRole("button", { name: "この内容で読み込む" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("セーブを読み込みました")).toBeVisible();
  expect(await money(page)).toBeCloseTo(saved, 6);
  expect(await page.evaluate(() => window.__ugf!.game.state.stats.clicks)).toBe(4);
});

test("jump to frontier and minimap work without arrow buttons", async ({ page }) => {
  await boot(page);
  // 矢印で少しずつ動かすボタンは無い
  const names = await page
    .getByRole("button")
    .evaluateAll((bs) =>
      bs.map((b) => `${b.getAttribute("aria-label") ?? ""} ${b.textContent ?? ""}`),
    );
  for (const n of names) expect(n).not.toMatch(/[←→↑↓]|[上下左右]へ/);

  const camY = () => page.evaluate(() => window.__ugf!.map.camera().y);
  const start = await camY();

  // ミニマップの下の方を押すと深いところへ
  const mini = page.getByRole("button", { name: /ミニマップ/ });
  const box = (await mini.boundingBox())!;
  await mini.click({ position: { x: box.width / 2, y: box.height * 0.9 } });
  const deep = await camY();
  expect(deep).toBeGreaterThan(start + 500);

  // 「採掘場へ移動」で最前線に戻る（掘削面が画面の中に入る）
  await page.getByRole("button", { name: "採掘場へ移動" }).click();
  expect(await camY()).toBeLessThan(deep);
  const face = await page.evaluate(() => {
    const u = window.__ugf!;
    const f = u.layout().digFace;
    return u.toScreen({ x: f.x + f.w / 2, y: f.y + f.h / 2 });
  });
  expect(face.x).toBeGreaterThanOrEqual(0);
  expect(face.x).toBeLessThanOrEqual(1280);
  expect(face.y).toBeGreaterThanOrEqual(0);
  expect(face.y).toBeLessThanOrEqual(800);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("tapping the dig face earns money; save status and depth stay readable", async ({
    page,
  }) => {
    await boot(page);
    const canvas = page.locator("#map canvas");
    await expect(canvas).toHaveAttribute("data-hint", "ここをタップして掘る");
    // シートを閉じていても保存の状態が見え、上の帯の深さには見出しがある
    await expect(page.getByTestId("save-status")).toBeVisible();
    await expect(page.getByTestId("save-status")).toContainText("自動セーブ");
    await expect(page.getByText("深さ", { exact: true })).toBeVisible();

    const p = await facePoint(page);
    for (let i = 0; i < 3; i++) await page.touchscreen.tap(p.x, p.y);
    expect(await money(page)).toBeGreaterThan(0);
    await expect(page.getByTestId("money")).not.toHaveText("0 G");
    await expect(canvas).not.toHaveAttribute("data-hint");
  });

  test("tapping a machine shows its card; tapping elsewhere hides it", async ({ page }) => {
    await boot(page);
    await page.evaluate(() => {
      const { game } = window.__ugf!;
      game.state.money = 1000;
      game.buyMachine("drill", "topsoil");
    });
    const card = page.getByTestId("machine-info");
    const p = await page.evaluate(() => {
      const u = window.__ugf!;
      const m = u.game.state.machines.find((x) => x.type === "drill")!;
      const r = u.layout().slots.get(m.id)!;
      return u.toScreen({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
    });
    await page.touchscreen.tap(p.x, p.y);
    // 指を離したあとも出たまま
    await page.waitForTimeout(200);
    await expect(card).toBeVisible();
    await expect(card).toContainText("採掘ドリル");
    // 機械の無いところ（広間の空き）をタップすると消える
    await page.touchscreen.tap(p.x, p.y + 110);
    await expect(card).toBeHidden();
  });
});
