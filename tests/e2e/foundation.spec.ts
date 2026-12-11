import { expect, test, type Page } from "@playwright/test";
import { buyMachine } from "../../src/core/actions";
import { CONTENT } from "../../src/content";
import { newGame } from "../../src/core/state";
import type { GameState } from "../../src/core/types";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 土台（性能とセーブ）：1本のループ、新しい版のセーブを守る。

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

/** text を本体のセーブとして置いてから開く（再読み込みでは置き直さない）。 */
async function seed(page: Page, text: string): Promise<void> {
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem(key!, value!);
      sessionStorage.setItem("seeded", "1");
    },
    [MAIN_SAVE_KEY, text],
  );
}

/** 表土のラインが動いている工場。 */
function factory(now: number): GameState {
  const s = newGame(now);
  s.money = 1e6;
  s.guide.hidden = true;
  for (const [t, l] of [
    ["drill", "topsoil"],
    ["belt", "topsoil"],
    ["ship-depot", "surface"],
  ] as const)
    buyMachine(s, CONTENT, t, l);
  return s;
}

test("one loop: coming back after a long gap catches up the time away", async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  const s = factory(now);
  await seed(page, encode(s, now));
  await page.goto("/");
  await expect(page.getByTestId("money")).toBeVisible();
  await page.waitForFunction(() => !!window.__ugf?.map);
  const before = await page.evaluate(() => window.__ugf!.game.state.money);
  // 2時間、フレームが来なかった（タブを隠していた・スリープしていた）
  await page.clock.fastForward("02:00:00");
  await expect(page.getByRole("status").filter({ hasText: "おかえり！留守の" })).toBeVisible();
  const after = await page.evaluate(() => window.__ugf!.game.state.money);
  expect(after).toBeGreaterThan(before);
});

/** 新しい版のゲームが書いた本体のセーブ（この版では読めない v99）。 */
function newerSave(): string {
  const env = JSON.parse(encode(factory(Date.now()), Date.now(), "newer-page"));
  return JSON.stringify({ ...env, v: 99 });
}

/** localStorage のセーブの欄と、IndexedDB のスナップショットの数。 */
async function saveSlots(page: Page) {
  return page.evaluate(async () => {
    const keys: Record<string, string | null> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (k.startsWith("ugf.save.")) keys[k] = localStorage.getItem(k);
    }
    const snapshots = await new Promise<number>((resolve) => {
      const r = indexedDB.open("ugf");
      r.onsuccess = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains("snapshots")) return resolve(0);
        const c = db.transaction("snapshots").objectStore("snapshots").count();
        c.onsuccess = () => resolve(c.result);
        c.onerror = () => resolve(-1);
      };
      r.onerror = () => resolve(-1);
    });
    return { keys, snapshots };
  });
}

test("a save from a newer version: no new game, nothing written, a reload is asked for", async ({
  page,
}) => {
  const text = newerSave();
  await seed(page, text);
  await page.goto("/");
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText(
    "新しい版のゲームで保存されたデータです。ページを再読み込みしてください。",
  );
  await expect(dialog.getByRole("button", { name: "再読み込み" })).toBeEnabled();
  // 書き出せる前の版のセーブは無い
  await expect(dialog.getByRole("button", { name: "セーブを書き出す" })).toBeDisabled();
  await expect(dialog).toContainText("この画面で書き出せるセーブはありません");
  // ゲームは始まっていない（マップも HUD も無い）
  expect(await page.evaluate(() => window.__ugf === undefined)).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    dispatchEvent(new Event("pagehide"));
  });
  await page.waitForTimeout(1_500);
  expect(await saveSlots(page)).toEqual({ keys: { "ugf.save.main": text }, snapshots: 0 });
});

test("a newer-version main written later by another tab stops this tab's saving", async ({
  page,
}) => {
  await seed(page, encode(factory(Date.now()), Date.now()));
  await page.goto("/");
  await expect(page.getByTestId("money")).toBeVisible();
  await page.waitForFunction(() => !!window.__ugf?.map);
  const text = newerSave();
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key!, value!);
      dispatchEvent(new StorageEvent("storage", { key }));
    },
    [MAIN_SAVE_KEY, text],
  );
  await expect(
    page.getByRole("alert").filter({ hasText: "新しい版のゲームで保存されたデータです" }),
  ).toBeVisible();
  // ページを離れるときの保存も書かない
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(500);
  expect((await saveSlots(page)).keys["ugf.save.main"]).toBe(text);
});

/** 本体のセーブの封筒の savedAt（無ければ null）。 */
async function mainSavedAt(page: Page): Promise<number | null> {
  return page.evaluate((key) => {
    const text = localStorage.getItem(key);
    return text ? (JSON.parse(text) as { savedAt: number }).savedAt : null;
  }, MAIN_SAVE_KEY);
}

for (const broken of ["render", "advance"] as const) {
  test(`one loop: if ${broken} throws every frame, the rest of the loop and the autosave keep running`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    const now = Date.now();
    await page.clock.install({ time: now });
    await seed(page, encode(factory(now), now));
    await page.goto("/");
    await expect(page.getByTestId("money")).toBeVisible();
    await page.waitForFunction(() => !!window.__ugf?.map);
    await page.evaluate((which) => {
      const u = window.__ugf!;
      const target = (which === "render" ? u.map : u.game) as unknown as Record<string, unknown>;
      target[which] = () => {
        throw new Error(`injected ${which} failure`);
      };
    }, broken);
    const before = await page.evaluate(() => window.__ugf!.game.state.money);
    const savedBefore = await mainSavedAt(page);
    if (broken === "render") {
      // ゲームは進み続ける（お金が増える）
      await expect
        .poll(() => page.evaluate(() => window.__ugf!.game.state.money))
        .toBeGreaterThan(before);
    }
    // 自動セーブの間隔（30秒）を過ぎても、自動セーブは書く
    await page.clock.fastForward("00:31");
    await page.clock.runFor(100);
    await expect.poll(() => mainSavedAt(page)).toBeGreaterThan(savedBefore ?? 0);
    expect(errors.some((e) => e.includes(`「${broken}」`))).toBe(true);
  });
}
