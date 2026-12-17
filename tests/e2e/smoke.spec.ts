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

test("Space digs and + / − zoom from the keyboard; the shop tabs move with the arrow keys", async ({
  page,
}) => {
  await boot(page);
  const clicks = () => page.evaluate(() => window.__ugf!.game.state.stats.clicks);
  const before = await clicks();
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press("Space");
  await expect.poll(clicks).toBe(before + 1);
  // マウスで押したボタンにフォーカスが残っていても、Space はボタンを押し直さずに掘る
  const numbers = page.getByRole("button", { name: "数値" });
  const pressedBefore = await numbers.getAttribute("aria-pressed");
  await numbers.click();
  const pressedAfter = await numbers.getAttribute("aria-pressed");
  expect(pressedAfter).not.toBe(pressedBefore);
  await page.keyboard.press("Space");
  await expect.poll(clicks).toBe(before + 2);
  await expect(numbers).toHaveAttribute("aria-pressed", pressedAfter!);
  await page.keyboard.press("Space");
  await expect.poll(clicks).toBe(before + 3);
  await expect(numbers).toHaveAttribute("aria-pressed", pressedAfter!);
  // キーボード（Tab）で来たボタンなら、Space はこれまでどおりボタンのもの
  await numbers.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(numbers).toBeFocused();
  await page.keyboard.press("Space");
  await expect(numbers).toHaveAttribute("aria-pressed", pressedBefore!);
  expect(await clicks()).toBe(before + 3);
  const zoom = () => page.evaluate(() => window.__ugf!.map.camera().zoom);
  const z0 = await zoom();
  await page.keyboard.press("+");
  await expect.poll(zoom).toBeGreaterThan(z0);
  await page.keyboard.press("-");
  await expect.poll(zoom).toBeCloseTo(z0);
  // タブ：←→ で隣のタブが開き、フォーカスも移る
  await page.getByRole("tab", { name: "機械" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "効果" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "効果" })).toHaveAttribute("aria-selected", "true");
  // ボタンにフォーカスがあるときの Space はそのボタンのもの（掘らない）
  await page.keyboard.press("Space");
  expect(await clicks()).toBe(before + 3);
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
  await page.getByRole("button", { name: "その他" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const z1 = await zoom();
  const c1 = await clicks();
  await page.keyboard.press("Space");
  await page.keyboard.press("+");
  await page.waitForTimeout(200);
  expect(await clicks()).toBe(c1);
  expect(await zoom()).toBe(z1);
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
  // マップの上の機械の無いところ（広間の空き）へ動かすと消える
  const empty = { x: p.x, y: p.y + 110 };
  expect(
    await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? null, empty),
  ).toBe("CANVAS");
  await page.mouse.move(empty.x, empty.y);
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

test.describe("on a 1024px desktop", () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test("the right end of the world can be dragged out from under the shop", async ({ page }) => {
    await boot(page);
    const shop = (await page.getByRole("complementary", { name: "ショップ" }).boundingBox())!;
    const ctl = (await page.getByRole("navigation", { name: "マップの操作" }).boundingBox())!;
    const worldRight = () =>
      page.evaluate(() => window.__ugf!.toScreen({ x: window.__ugf!.layout().width, y: 0 }).x);
    // はじめは左寄せで、世界の右側（電力の区画・猫小屋）はショップの下
    expect(await worldRight()).toBeGreaterThan(shop.x);

    // 地上の空をつかんで左へドラッグ
    await page.mouse.move(500, 140);
    await page.mouse.down();
    await page.mouse.move(300, 140, { steps: 5 });
    await page.mouse.move(-200, 140, { steps: 5 });
    await page.mouse.up();
    const right = await worldRight();
    expect(right).toBeLessThanOrEqual(ctl.x);
    expect(right).toBeLessThan(shop.x);
    // 動かしすぎて世界の外が見えることはない（右端はパネルの手前でぴったり止まる）
    expect(right).toBeGreaterThan(ctl.x - 16);
  });
});

test.describe("on the playtester's 1760x862 screen (Ruling AD)", () => {
  test.use({ viewport: { width: 1760, height: 862 } });

  test("the world fills the map area: its right edge meets the map controls' side", async ({
    page,
  }) => {
    await boot(page);
    const cam = await page.evaluate(() => window.__ugf!.map.camera());
    // 既定は画面に合わせた小数の拡大率（右の 384px はショップと地図の操作）
    expect(cam.zoom).toBeCloseTo((1760 - 384) / 896, 6);
    const edges = await page.evaluate(() => {
      const u = window.__ugf!;
      return {
        left: u.toScreen({ x: 0, y: 0 }).x,
        right: u.toScreen({ x: u.layout().width, y: 0 }).x,
      };
    });
    expect(edges.left).toBeCloseTo(0, 0);
    expect(Math.abs(edges.right - (1760 - 384))).toBeLessThanOrEqual(2);
    const ctl = (await page.getByRole("navigation", { name: "マップの操作" }).boundingBox())!;
    expect(edges.right).toBeLessThanOrEqual(ctl.x);
    expect(ctl.x - edges.right).toBeLessThan(16);

    // 拡大・縮小のボタンは段を動き、合わせた拡大率を通って戻ってこられる
    const zoom = () => page.evaluate(() => window.__ugf!.map.camera().zoom);
    await page.getByRole("button", { name: "拡大" }).click();
    expect(await zoom()).toBe(2);
    await page.getByRole("button", { name: "縮小" }).click();
    expect(await zoom()).toBeCloseTo((1760 - 384) / 896, 6);
    await page.getByRole("button", { name: "縮小" }).click();
    expect(await zoom()).toBe(1);
    // いちばん小さい段で縮小を続けても止まったまま（いきなり拡大に戻らない）
    await page.getByRole("button", { name: "縮小" }).click();
    expect(await zoom()).toBe(0.5);
    await page.getByRole("button", { name: "縮小" }).click();
    expect(await zoom()).toBe(0.5);
    // 拡大していけば画面に合わせた倍率を通る（そこからは、また画面に付いていく）
    await page.getByRole("button", { name: "拡大" }).click();
    expect(await zoom()).toBe(1);
    await page.getByRole("button", { name: "拡大" }).click();
    expect(await zoom()).toBeCloseTo((1760 - 384) / 896, 6);
    await page.setViewportSize({ width: 1700, height: 862 });
    await expect.poll(zoom).toBeCloseTo((1700 - 384) / 896, 6);
    await page.getByRole("button", { name: "縮小" }).click();
    expect(await zoom()).toBe(1);

    // 手で変えた拡大率は、画面の大きさが変わっても保つ
    await page.setViewportSize({ width: 1600, height: 862 });
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1600);
    await page.waitForTimeout(200);
    expect(await zoom()).toBe(1);
  });

  test("before any manual zoom, resizing re-fits the world to the new width", async ({ page }) => {
    await boot(page);
    await page.setViewportSize({ width: 1500, height: 862 });
    await expect
      .poll(() => page.evaluate(() => window.__ugf!.map.camera().zoom))
      .toBeCloseTo((1500 - 384) / 896, 6);
  });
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

  test("the top bar fits a played game's values without cutting the depth off", async ({
    page,
  }) => {
    await boot(page);
    // 電力の欄まで出る、桁の多い状態
    await page.evaluate(() => {
      const { game } = window.__ugf!;
      const s = game.state;
      s.money = 1e7;
      s.depth = 80;
      game.buyMachine("smelter", "topsoil");
      game.buyMachine("gen-coal", "topsoil");
      s.money = 12_600;
      s.cat.points = 123;
    });
    await expect(page.getByTestId("money")).toHaveText("1.26万 G");
    await expect(page.getByText("電力", { exact: true })).toBeVisible();
    await expect(page.getByText("80.00 m")).toBeVisible();
    const depth = (await page.getByText("80.00 m").boundingBox())!;
    expect(depth.x).toBeGreaterThanOrEqual(0);
    expect(depth.y).toBeGreaterThanOrEqual(0);
    expect(depth.x + depth.width).toBeLessThanOrEqual(390);
    expect(depth.y + depth.height).toBeLessThanOrEqual(844);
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

// 地図をいちばん上まで動かすと、地上（やぐらの先まで）がお金の帯と効果チップの下に全部見える。
// 帯が2段に折り返しても（深さ「779.39 m」と「◯◯まで あと◯」）チップの下まで下ろせること
for (const [name, viewport, phone] of [
  ["1280x800", { width: 1280, height: 800 }, false],
  ["1760x862", { width: 1760, height: 862 }, false],
  ["a phone", { width: 390, height: 844 }, true],
] as const) {
  test.describe(`at the top on ${name}`, () => {
    test.use(phone ? { viewport, hasTouch: true, isMobile: true } : { viewport });

    test("the whole surface strip shows below the top bar and the chips", async ({ page }) => {
      await boot(page);
      await page.evaluate(() => {
        const { game } = window.__ugf!;
        const s = game.state;
        s.money = 1e12;
        s.depth = 779.39;
        for (const id of ["smelter", "gen-coal", "drill", "belt"]) game.buyMachine(id, "topsoil");
        for (let i = 0; i < 4; i++) game.buyMachine("digger", "frontier");
        s.money = 176_600_000_000;
        s.cat.points = 1;
      });
      await expect(page.getByTestId("next-layer")).toBeVisible();
      await page.evaluate(() => window.__ugf!.map.jumpToDepth(0));
      await expect
        .poll(() =>
          page.evaluate(() => {
            const u = window.__ugf!;
            const host = document.getElementById("map")!.getBoundingClientRect();
            const hud = Math.max(
              ...[...document.querySelectorAll("#hud .hud-resources, #hud .hud-chips")].map(
                (e) => e.getBoundingClientRect().bottom,
              ),
            );
            const top = host.top + u.toScreen({ x: 0, y: 0 }).y;
            return top - hud;
          }),
        )
        .toBeGreaterThanOrEqual(0);
      const bottom = await page.evaluate(() => {
        const u = window.__ugf!;
        const host = document.getElementById("map")!.getBoundingClientRect();
        return host.top + u.toScreen({ x: 0, y: u.layout().surface.h }).y;
      });
      expect(bottom).toBeLessThanOrEqual(viewport.height);
    });
  });
}
