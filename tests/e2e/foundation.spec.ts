import type { Page } from "@playwright/test";
import { newGame } from "../../src/core/state";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";
import { boot, expect, gameState, hideTab, place, seedSave, stored, test } from "./helpers";

// 土台（性能とセーブ）：1本のループ、新しい版のセーブを守る。

/** 表土のラインが動いている工場のセーブ（tab：書いたページの印）。 */
function factorySave(now: number, tab?: string): string {
  const s = newGame(now);
  s.money = 1e6;
  s.guide.hidden = true;
  place(s, ["drill", "topsoil", 1], ["belt", "topsoil", 1], ["ship-depot", "surface", 1]);
  return encode(s, now, tab);
}

test("one loop: coming back after a long gap catches up the time away", async ({ page }) => {
  const now = Date.now();
  await page.clock.install({ time: now });
  await seedSave(page, factorySave(now));
  await boot(page);
  const before = (await gameState(page)).money;
  // 2時間、フレームが来なかった（タブを隠していた・スリープしていた）
  await page.clock.fastForward("02:00:00");
  await expect(page.getByRole("status").filter({ hasText: "おかえり！留守の" })).toBeVisible();
  expect((await gameState(page)).money).toBeGreaterThan(before);
});

/** 新しい版のゲームが書いた本体のセーブ（この版では読めない v99）。 */
function newerSave(): string {
  return JSON.stringify({ ...JSON.parse(factorySave(Date.now(), "newer-page")), v: 99 });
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
  await seedSave(page, text);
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
  await hideTab(page);
  await page.evaluate(() => dispatchEvent(new Event("pagehide")));
  await page.waitForTimeout(1_500);
  expect(await saveSlots(page)).toEqual({ keys: { "ugf.save.main": text }, snapshots: 0 });
});

test("a newer-version main written later by another tab stops this tab's saving", async ({
  page,
}) => {
  await seedSave(page, factorySave(Date.now()));
  await boot(page);
  const text = newerSave();
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, value);
      dispatchEvent(new StorageEvent("storage", { key }));
    },
    [MAIN_SAVE_KEY, text] as const,
  );
  await expect(
    page.getByRole("alert").filter({ hasText: "新しい版のゲームで保存されたデータです" }),
  ).toBeVisible();
  // ページを離れるときの保存も書かない
  await hideTab(page);
  await page.waitForTimeout(500);
  expect((await saveSlots(page)).keys["ugf.save.main"]).toBe(text);
});

/** 本体のセーブの封筒の savedAt（無ければ null）。 */
async function mainSavedAt(page: Page): Promise<number | null> {
  const text = await stored(page, MAIN_SAVE_KEY);
  return text ? (JSON.parse(text) as { savedAt: number }).savedAt : null;
}

for (const broken of ["render", "advance"] as const) {
  test(`one loop: if ${broken} throws every frame, the rest of the loop and the autosave keep running`, async ({
    page,
    errors,
  }) => {
    const now = Date.now();
    await page.clock.install({ time: now });
    await seedSave(page, factorySave(now));
    await boot(page);
    await page.evaluate((which) => {
      const { game, map } = window.__ugf!;
      const fail = () => {
        throw new Error(`injected ${which} failure`);
      };
      if (which === "render") map.render = fail;
      else game.advance = fail;
    }, broken);
    const before = (await gameState(page)).money;
    const savedBefore = await mainSavedAt(page);
    if (broken === "render") {
      // ゲームは進み続ける（お金が増える）
      await expect.poll(async () => (await gameState(page)).money).toBeGreaterThan(before);
    }
    // 自動セーブの間隔（30秒）を過ぎても、自動セーブは書く
    await page.clock.fastForward("00:31");
    await page.clock.runFor(100);
    await expect.poll(() => mainSavedAt(page)).toBeGreaterThan(savedBefore ?? 0);
    expect(errors.some((e) => e.includes(`「${broken}」`))).toBe(true);
  });
}
