import type { Page } from "@playwright/test";
import { newGame } from "../../src/core/state";
import { WORLD_W } from "../../src/render/world";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";
import {
  boot,
  buyButton,
  buyNow,
  expect,
  gameState,
  hideTab,
  openSaveMenu,
  PHONE,
  reload,
  shopRow,
  stored,
  test,
} from "./helpers";
import {
  bottom,
  boxOf,
  camera,
  center,
  digFaceBox,
  expectMapAt,
  machineBox,
  mapCanvas,
  right,
  surfaceBox,
  type Box,
  type Pt,
} from "./map-helpers";

// 通しテスト：本番ビルド（vp build → vp preview）を実際のブラウザで動かす。

const money = async (page: Page) => (await gameState(page)).money;
const clicks = async (page: Page) => (await gameState(page)).stats.clicks;
const zoom = async (page: Page) => (await camera(page)).zoom;

/** 最前線へ移動して、掘削面の真ん中の画面の位置を返す。 */
async function facePoint(page: Page): Promise<Pt> {
  await page.getByRole("button", { name: "採掘場へ移動" }).click();
  const p = center(await digFaceBox(page));
  await expectMapAt(page, p);
  return p;
}

async function digTimes(page: Page, n: number): Promise<void> {
  const p = await facePoint(page);
  for (let i = 0; i < n; i++) await page.mouse.click(p.x, p.y);
}

/** 画面全体のスクリーンショットから、四角の部分の画素を取り出す（PNG はページの 2D canvas で読む）。 */
async function crop(page: Page, png: Buffer, b: Box): Promise<number[]> {
  return page.evaluate(
    async ({ b64, b }) => {
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const bmp = await createImageBitmap(blob);
      const ctx = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d")!;
      ctx.drawImage(bmp, 0, 0);
      const r = Math.round;
      return Array.from(ctx.getImageData(r(b.x), r(b.y), r(b.width), r(b.height)).data);
    },
    { b64: png.toString("base64"), b },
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
  const canvas = mapCanvas(page);
  await expect(canvas).toHaveAttribute("data-hint", "ここをクリックして掘る");
  await digTimes(page, 1);
  await expect(canvas).not.toHaveAttribute("data-hint");
  await digTimes(page, 4);
  expect(await money(page)).toBeGreaterThan(0);
  await expect(shown).not.toHaveText("0 G");
  expect(await clicks(page)).toBe(5);
});

test("Space digs and + / − zoom from the keyboard; the shop tabs move with the arrow keys", async ({
  page,
}) => {
  await boot(page);
  const blur = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const before = await clicks(page);
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  await blur();
  await page.keyboard.press("Space");
  await expect.poll(() => clicks(page)).toBe(before + 1);
  // マウスで押したボタンにフォーカスが残っていても、Space はボタンを押し直さずに掘る
  const numbers = page.getByRole("button", { name: "数値" });
  const pressedBefore = await numbers.getAttribute("aria-pressed");
  await numbers.click();
  const pressedAfter = await numbers.getAttribute("aria-pressed");
  expect(pressedAfter).not.toBe(pressedBefore);
  await page.keyboard.press("Space");
  await expect.poll(() => clicks(page)).toBe(before + 2);
  await expect(numbers).toHaveAttribute("aria-pressed", pressedAfter!);
  await page.keyboard.press("Space");
  await expect.poll(() => clicks(page)).toBe(before + 3);
  await expect(numbers).toHaveAttribute("aria-pressed", pressedAfter!);
  // キーボード（Tab）で来たボタンなら、Space はこれまでどおりボタンのもの
  await numbers.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(numbers).toBeFocused();
  await page.keyboard.press("Space");
  await expect(numbers).toHaveAttribute("aria-pressed", pressedBefore!);
  expect(await clicks(page)).toBe(before + 3);
  const z0 = await zoom(page);
  await page.keyboard.press("+");
  await expect.poll(() => zoom(page)).toBeGreaterThan(z0);
  await page.keyboard.press("-");
  await expect.poll(() => zoom(page)).toBeCloseTo(z0);
  // タブ：←→ で隣のタブが開き、フォーカスも移る
  await page.getByRole("tab", { name: "機械" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "効果" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "効果" })).toHaveAttribute("aria-selected", "true");
  // ボタンにフォーカスがあるときの Space はそのボタンのもの（掘らない）
  await page.keyboard.press("Space");
  expect(await clicks(page)).toBe(before + 3);
  // Alt・Ctrl・⌘・Shift つきの矢印や Home / End はブラウザのもの（Alt＋← で戻る）：タブは動かず、横取りもしない
  await page.evaluate(() => {
    addEventListener("keydown", (e) => {
      (window as unknown as { lastPrevented: boolean }).lastPrevented = e.defaultPrevented;
    });
  });
  const prevented = () =>
    page.evaluate(() => (window as unknown as { lastPrevented: boolean }).lastPrevented);
  for (const combo of [
    "Alt+ArrowLeft",
    "Control+ArrowRight",
    "Meta+ArrowLeft",
    "Shift+End",
    "Control+Home",
  ]) {
    await page.keyboard.press(combo);
    await expect(page.getByRole("tab", { name: "効果" }), combo).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(await prevented(), combo).toBe(false);
  }
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "猫" })).toHaveAttribute("aria-selected", "true");
  expect(await prevented()).toBe(true);
  // aria-modal のダイアログが開いているあいだは、フォーカスが body にあっても掘らず、拡大もしない
  await openSaveMenu(page);
  await blur();
  const z1 = await zoom(page);
  const c1 = await clicks(page);
  await page.keyboard.press("Space");
  await page.keyboard.press("+");
  await page.waitForTimeout(200);
  expect(await clicks(page)).toBe(c1);
  expect(await zoom(page)).toBe(z1);
});

test("buying a machine shows it on the map and in the shop count", async ({ page }) => {
  await boot(page);
  const buy = buyButton(page, "採掘ドリル");
  await expect(buy).toBeDisabled();
  // 最初のドリル（15 G）が買えるまで掘る
  const p = await facePoint(page);
  for (let i = 0; i < 100 && (await buy.isDisabled()); i++) await page.mouse.click(p.x, p.y);
  await expect(buy).toBeEnabled();

  // 買う前の画面を撮っておく（このあとカメラは動かさない）
  const before = await page.screenshot();

  await buy.click();
  await expect(shopRow(page, "drill")).toContainText("採掘ドリル×1");

  // 地図の上にも置かれている：ドリルの四角が画面内（ショップの外）にあり、そこの画素が変わった
  const drill = await machineBox(page, "drill");
  const shop = await boxOf(page.getByRole("complementary", { name: "ショップ" }));
  expect(drill.x).toBeGreaterThanOrEqual(0);
  expect(right(drill)).toBeLessThan(shop.x);
  expect(drill.y).toBeGreaterThanOrEqual(0);
  expect(bottom(drill)).toBeLessThanOrEqual(800);
  await page.waitForTimeout(300);
  const after = await page.screenshot();
  expect(await crop(page, after, drill)).not.toEqual(await crop(page, before, drill));
});

test("hovering a machine shows what it is and what it acts on", async ({ page }) => {
  await boot(page);
  // ドリルを 1 台置く（掘ってお金を貯めるのは別のテストで見ているので、ここでは直接）
  await buyNow(page, { money: 1000 }, ["drill", "topsoil", 1]);
  const card = page.getByTestId("machine-info");
  await expect(card).toBeHidden();
  // PC の幅では、世界の幅がまるごとショップの左に収まる（横に動かさなくても機械が見える）
  const p = center(await machineBox(page, "drill"));
  const shop = await boxOf(page.getByRole("complementary", { name: "ショップ" }));
  expect(p.x).toBeLessThan(shop.x);
  expect(right(await surfaceBox(page))).toBeLessThan(shop.x);

  await page.mouse.move(p.x, p.y);
  await expect(card).toBeVisible();
  await expect(card).toContainText("採掘ドリル");
  await expect(card).toContainText("表土");
  await expect(card).toContainText("この層の鉱石を掘る → 運搬へ");
  await expect(card).toContainText("この層に 1台");
  // マップの上の機械の無いところ（広間の空き）へ動かすと消える
  const empty = { x: p.x, y: p.y + 110 };
  await expectMapAt(page, empty);
  await page.mouse.move(empty.x, empty.y);
  await expect(card).toBeHidden();
});

test("reload keeps progress", async ({ page }) => {
  await boot(page);
  await digTimes(page, 6);
  const earned = await money(page);
  expect(earned).toBeGreaterThan(0);
  expect(await stored(page, MAIN_SAVE_KEY)).toBeNull();

  // タブが隠れたら、自動セーブの間隔を待たずに保存する
  await hideTab(page);
  expect(await stored(page, MAIN_SAVE_KEY)).not.toBeNull();
  await expect(page.getByTestId("save-status")).toContainText("自動セーブ済み");
  const shown = await page.getByTestId("money").textContent();

  await reload(page);
  expect(await money(page)).toBeCloseTo(earned, 6);
  await expect(page.getByTestId("money")).toHaveText(shown!);
  expect(await clicks(page)).toBe(6);
});

test("exported save can be imported", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-write"]);
  await boot(page);
  await digTimes(page, 4);
  const saved = await money(page);

  await page.getByRole("button", { name: "セーブを書き出す" }).click();
  const exporting = page.getByRole("dialog", { name: "セーブを書き出す" });
  const exported = await exporting.getByRole("textbox").inputValue();
  expect(exported.length).toBeGreaterThan(20);
  // 開くと下部の最初のボタンへフォーカスが移り、押すとコピーしたことが分かる
  const copy = exporting.getByRole("button", { name: "コピー" });
  await expect(copy).toBeFocused();
  await copy.click();
  await expect(copy).toHaveText("コピーしました");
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
  expect(await clicks(page)).toBe(4);
});

test("a save file that is still being read when the player cancels is not imported", async ({
  page,
}) => {
  await boot(page);
  await digTimes(page, 4);
  const before = await money(page);
  // ゆっくりしか読めないファイル（クラウドの保存先など）の代わり：合図があるまで読み終わらない
  await page.evaluate(() => {
    Blob.prototype.text = function (this: Blob) {
      return new Promise((ok) => {
        addEventListener("finish-reading", () => ok(new Response(this).text()), { once: true });
      });
    };
  });
  const other = newGame(Date.now());
  other.money = 123_456;
  await page.getByRole("button", { name: "読み込む", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "セーブを読み込む" });
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "save.json",
    mimeType: "application/json",
    buffer: Buffer.from(encode(other, other.now)),
  });
  await dialog.getByRole("button", { name: "やめる" }).click();
  await expect(dialog).toBeHidden();
  await page.evaluate(() => dispatchEvent(new Event("finish-reading")));
  await page.waitForTimeout(300);
  expect(await clicks(page)).toBe(4);
  expect(await money(page)).toBeCloseTo(before, 6);
  await expect(page.getByText("セーブを読み込みました")).toHaveCount(0);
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

  const camY = async () => (await camera(page)).y;
  const start = await camY();

  // ミニマップの下の方を押すと深いところへ
  const mini = page.getByRole("button", { name: /ミニマップ/ });
  const box = await boxOf(mini);
  await mini.click({ position: { x: box.width / 2, y: box.height * 0.9 } });
  const deep = await camY();
  expect(deep).toBeGreaterThan(start + 500);

  // 「採掘場へ移動」で最前線に戻る（掘削面が画面の中に入る）
  await page.getByRole("button", { name: "採掘場へ移動" }).click();
  expect(await camY()).toBeLessThan(deep);
  const face = center(await digFaceBox(page));
  expect(face.x).toBeGreaterThanOrEqual(0);
  expect(face.x).toBeLessThanOrEqual(1280);
  expect(face.y).toBeGreaterThanOrEqual(0);
  expect(face.y).toBeLessThanOrEqual(800);
});

test.describe("on a 1024px desktop", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("the right end of the world can be dragged out from under the shop", async ({ page }) => {
    await boot(page);
    const shop = await boxOf(page.getByRole("complementary", { name: "ショップ" }));
    const ctl = await boxOf(page.getByRole("navigation", { name: "マップの操作" }));
    const worldRight = async () => right(await surfaceBox(page));
    // はじめは左寄せで、世界の右側（電力の区画・猫小屋）はショップの下
    expect(await worldRight()).toBeGreaterThan(shop.x);

    // 地上の空をつかんで左へドラッグ
    await page.mouse.move(500, 140);
    await page.mouse.down();
    await page.mouse.move(300, 140, { steps: 5 });
    await page.mouse.move(-200, 140, { steps: 5 });
    await page.mouse.up();
    const edge = await worldRight();
    expect(edge).toBeLessThanOrEqual(ctl.x);
    expect(edge).toBeLessThan(shop.x);
    // 動かしすぎて世界の外が見えることはない（右端はパネルの手前でぴったり止まる）
    expect(edge).toBeGreaterThan(ctl.x - 16);
  });
});

test.describe("on the playtester's 1760x862 screen (Ruling AD)", () => {
  test.use({ viewport: { width: 1760, height: 862 } });

  /** 画面の幅 w に世界の幅をちょうど合わせた拡大率（右の 384px はショップと地図の操作）。 */
  const fit = (w: number) => (w - 384) / WORLD_W;

  test("the world fills the map area: its right edge meets the map controls' side", async ({
    page,
  }) => {
    await boot(page);
    // 既定は画面に合わせた小数の拡大率
    expect(await zoom(page)).toBeCloseTo(fit(1760), 6);
    const world = await surfaceBox(page);
    expect(world.x).toBeCloseTo(0, 0);
    expect(Math.abs(right(world) - (1760 - 384))).toBeLessThanOrEqual(2);
    const ctl = await boxOf(page.getByRole("navigation", { name: "マップの操作" }));
    expect(right(world)).toBeLessThanOrEqual(ctl.x);
    expect(ctl.x - right(world)).toBeLessThan(16);

    // 拡大・縮小のボタンは段を動き、合わせた拡大率を通って戻ってこられる
    const zoomIn = page.getByRole("button", { name: "拡大" });
    const zoomOut = page.getByRole("button", { name: "縮小" });
    await zoomIn.click();
    expect(await zoom(page)).toBe(2);
    await zoomOut.click();
    expect(await zoom(page)).toBeCloseTo(fit(1760), 6);
    await zoomOut.click();
    expect(await zoom(page)).toBe(1);
    // いちばん小さい段で縮小を続けても止まったまま（いきなり拡大に戻らない）
    await zoomOut.click();
    expect(await zoom(page)).toBe(0.5);
    await zoomOut.click();
    expect(await zoom(page)).toBe(0.5);
    // 拡大していけば画面に合わせた倍率を通る（そこからは、また画面に付いていく）
    await zoomIn.click();
    expect(await zoom(page)).toBe(1);
    await zoomIn.click();
    expect(await zoom(page)).toBeCloseTo(fit(1760), 6);
    await page.setViewportSize({ width: 1700, height: 862 });
    await expect.poll(() => zoom(page)).toBeCloseTo(fit(1700), 6);
    await zoomOut.click();
    expect(await zoom(page)).toBe(1);

    // 手で変えた拡大率は、画面の大きさが変わっても保つ
    await page.setViewportSize({ width: 1600, height: 862 });
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1600);
    await page.waitForTimeout(200);
    expect(await zoom(page)).toBe(1);
  });

  test("before any manual zoom, resizing re-fits the world to the new width", async ({ page }) => {
    await boot(page);
    await page.setViewportSize({ width: 1500, height: 862 });
    await expect.poll(() => zoom(page)).toBeCloseTo(fit(1500), 6);
  });
});

test.describe("on a phone", () => {
  test.use(PHONE);

  test("tapping the dig face earns money; save status and depth stay readable", async ({
    page,
  }) => {
    await boot(page);
    const canvas = mapCanvas(page);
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

  test("the top bar fits a played game's values without cutting the depth off", async ({
    page,
  }) => {
    await boot(page);
    // 電力の欄まで出る、桁の多い状態
    await buyNow(
      page,
      { money: 1e7, depth: 80 },
      ["smelter", "topsoil", 1],
      ["gen-coal", "topsoil", 1],
    );
    await page.evaluate(() => {
      const s = window.__ugf!.game.state;
      s.money = 12_600;
      s.cat.points = 123;
    });
    await expect(page.getByTestId("money")).toHaveText("1.26万 G");
    await expect(page.getByText("電力", { exact: true })).toBeVisible();
    await expect(page.getByText("80.00 m")).toBeVisible();
    const depth = await boxOf(page.getByText("80.00 m"));
    expect(depth.x).toBeGreaterThanOrEqual(0);
    expect(depth.y).toBeGreaterThanOrEqual(0);
    expect(right(depth)).toBeLessThanOrEqual(PHONE.viewport.width);
    expect(bottom(depth)).toBeLessThanOrEqual(PHONE.viewport.height);
  });

  test("tapping a machine shows its card; tapping elsewhere hides it", async ({ page }) => {
    await boot(page);
    await buyNow(page, { money: 1000 }, ["drill", "topsoil", 1]);
    const card = page.getByTestId("machine-info");
    const p = center(await machineBox(page, "drill"));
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

// 地図をいちばん上まで動かすと、地上（やぐらの先まで）がお金の帯と効果チップの下に全部見える。
// 帯が2段に折り返しても（深さ「779.39 m」と「◯◯まで あと◯」）チップの下まで下ろせること
for (const [name, screen] of [
  ["1280x800", { viewport: { width: 1280, height: 800 } }],
  ["1760x862", { viewport: { width: 1760, height: 862 } }],
  ["a phone", PHONE],
] as const) {
  test.describe(`at the top on ${name}`, () => {
    test.use(screen);

    test("the whole surface strip shows below the top bar and the chips", async ({ page }) => {
      await boot(page);
      await buyNow(
        page,
        { money: 1e12, depth: 779.39 },
        ["smelter", "topsoil", 1],
        ["gen-coal", "topsoil", 1],
        ["drill", "topsoil", 1],
        ["belt", "topsoil", 1],
        ["digger", "frontier", 4],
      );
      await page.evaluate(() => {
        const s = window.__ugf!.game.state;
        s.money = 176_600_000_000;
        s.cat.points = 1;
      });
      await expect(page.getByTestId("next-layer")).toBeVisible();
      await page.evaluate(() => window.__ugf!.map.jumpToDepth(0));
      const hudBottom = async () =>
        Math.max(
          bottom(await boxOf(page.locator("#hud .hud-resources"))),
          bottom(await boxOf(page.locator("#hud .hud-chips"))),
        );
      await expect
        .poll(async () => (await surfaceBox(page)).y - (await hudBottom()))
        .toBeGreaterThanOrEqual(0);
      expect(bottom(await surfaceBox(page))).toBeLessThanOrEqual(screen.viewport.height);
    });
  });
}
