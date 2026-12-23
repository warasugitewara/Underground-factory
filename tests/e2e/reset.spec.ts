import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { BALANCE_REV, type GameState } from "../../src/core/types";
import { MAIN_SAVE_KEY } from "../../src/save/storage";
import { boot, expect, gameState, openSaveMenu, reload, seedSave, stored, test } from "./helpers";

// 「はじめから」と、大きなバランス調整より前のセーブへのお知らせ（Ruling AB）。

/** 「やり直す前の工場」の置き場所。 */
const BEFORE_RESET_KEY = "ugf.save.beforeReset";

/** セーブの「その他」から、操作を選ぶ。 */
async function saveMenu(page: Page, item: string): Promise<void> {
  const menu = await openSaveMenu(page);
  await menu.getByRole("button", { name: item, exact: true }).click();
  await expect(menu).toBeHidden();
}

/** セーブの文字（封筒 { savedAt, data, … } の中の data が、状態の JSON）から、状態を読む。 */
const savedState = (text: string | null): GameState => JSON.parse(JSON.parse(text!).data);

/** IndexedDB のスナップショット（ugf / snapshots）の状態。 */
async function snapshotStates(page: Page): Promise<GameState[]> {
  const texts = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open("ugf", 1);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    const recs = await new Promise<Array<{ text: string }>>((res, rej) => {
      const q = db.transaction("snapshots", "readonly").objectStore("snapshots").getAll();
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    db.close();
    return recs.map((r) => r.text);
  });
  return texts.map(savedState);
}

test("start over: confirm, new game; the old factory is kept and can be restored after reloads", async ({
  page,
}) => {
  await boot(page);
  await page.evaluate(() => {
    Object.assign(window.__ugf!.game.state, { money: 4321, depth: 77, earnedAllTime: 9_999 });
  });
  // 「やり直す前の工場」がまだ無ければ、戻す操作は出ない
  const menu = await openSaveMenu(page);
  await expect(menu.getByRole("button", { name: "やり直す前の工場に戻す" })).toHaveCount(0);
  await menu.getByRole("button", { name: "閉じる" }).click();
  await saveMenu(page, "はじめから");
  const confirm = page.getByRole("alertdialog", { name: "はじめからやり直す" });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText("セーブを書き出す");
  // やめれば何も変わらない
  await confirm.getByRole("button", { name: "やめる" }).click();
  await expect(confirm).toBeHidden();
  expect((await gameState(page)).depth).toBe(77);

  await saveMenu(page, "はじめから");
  await confirm.getByRole("button", { name: "はじめからやり直す" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByText("はじめからやり直しました")).toBeVisible();
  expect(await gameState(page)).toMatchObject({ depth: 0, machines: [] });
  // 本体は新しいゲーム、前の工場はスナップショットに残っている
  expect(savedState(await stored(page, MAIN_SAVE_KEY)).depth).toBe(0);
  await expect
    .poll(async () => (await snapshotStates(page)).some((s) => s.money === 4321 && s.depth === 77))
    .toBe(true);
  // 前の工場は、間引かれない場所にも取ってある
  const kept = async () => savedState(await stored(page, BEFORE_RESET_KEY));
  expect(await kept()).toMatchObject({ money: 4321, depth: 77 });

  // すぐにもう一度「はじめから」をしても、取ってある工場（こちらのほうが進んでいる）は消えない
  await saveMenu(page, "はじめから");
  await expect(confirm).toContainText("そのまま取っておきます");
  await confirm.getByRole("button", { name: "はじめからやり直す" }).click();
  await expect(confirm).toBeHidden();
  expect(await kept()).toMatchObject({ money: 4321, depth: 77 });

  // 何度か読み込み直しても（読み込むたびにスナップショットが増える）、戻せる
  for (let i = 0; i < 3; i++) {
    await reload(page);
    expect((await gameState(page)).depth).toBe(0);
  }
  await saveMenu(page, "やり直す前の工場に戻す");
  const restore = page.getByRole("alertdialog", { name: "やり直す前の工場に戻す" });
  await expect(restore).toBeVisible();
  await restore.getByRole("button", { name: "戻す", exact: true }).click();
  await expect(restore).toBeHidden();
  await expect(page.getByText("やり直す前の工場に戻しました")).toBeVisible();
  const back = await gameState(page);
  expect(back.depth).toBe(77);
  expect(back.money).toBeGreaterThanOrEqual(4321);
  // 本体にも書かれていて、読み込み直しても戻ったまま。取っておいた工場も残る
  await reload(page);
  expect((await gameState(page)).depth).toBe(77);
  expect(await stored(page, BEFORE_RESET_KEY)).not.toBeNull();
});

test("a save from before the rebalance shows a one-time notice that offers starting over", async ({
  page,
}) => {
  // 公開した最初の版（7559537）で遊んだセーブ（バランスの印が無い）
  await seedSave(page, readFileSync("src/save/__fixtures__/v1-save.json", "utf8"));
  await boot(page);
  const notice = page.getByRole("dialog", { name: "バランスを大きく調整しました" });
  await expect(notice).toBeVisible();
  // 進みはそのまま読めている
  expect((await gameState(page)).machines.length).toBeGreaterThan(100);
  // お知らせから「はじめから」の確認へ行ける（やめても戻らない）
  await notice.getByRole("button", { name: "はじめからやり直す…" }).click();
  const confirm = page.getByRole("alertdialog", { name: "はじめからやり直す" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "やめる" }).click();
  await expect(notice).toBeHidden();
  await expect(confirm).toBeHidden();

  // 読んだ印は保存され、読み込み直しても出ない
  await reload(page);
  await page.waitForTimeout(300);
  await expect(notice).toBeHidden();
  const read = await gameState(page);
  expect(read.balanceRev).toBe(BALANCE_REV);
  expect(read.machines.length).toBeGreaterThan(100);
});
