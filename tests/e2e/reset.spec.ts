import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 「はじめから」と、大きなバランス調整より前のセーブへのお知らせ（Ruling AB）。

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

/** セーブの「その他」から、操作を選ぶ。 */
async function saveMenu(page: Page, item: string): Promise<void> {
  await page.getByRole("button", { name: "セーブのその他の操作" }).click();
  const menu = page.getByRole("dialog", { name: "セーブのその他の操作" });
  await menu.getByRole("button", { name: item, exact: true }).click();
  await expect(menu).toBeHidden();
}

async function boot(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("money")).toBeVisible();
  await page.waitForFunction(() => !!window.__ugf?.map);
}

/** IndexedDB のスナップショット（ugf / snapshots）の中身を、セーブの data として読む。 */
async function snapshotStates(page: Page): Promise<Array<{ money: number; depth: number }>> {
  return page.evaluate(async () => {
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
    return recs.map((r) => JSON.parse(JSON.parse(r.text).data));
  });
}

test("start over: confirm, new game; the old factory is kept and can be restored after reloads", async ({
  page,
}) => {
  await boot(page);
  await page.evaluate(() => {
    const s = window.__ugf!.game.state;
    s.money = 4321;
    s.depth = 77;
    s.earnedAllTime = 9_999;
  });
  // 「やり直す前の工場」がまだ無ければ、戻す操作は出ない
  await page.getByRole("button", { name: "セーブのその他の操作" }).click();
  await expect(page.getByRole("button", { name: "やり直す前の工場に戻す" })).toHaveCount(0);
  await page.getByRole("button", { name: "閉じる" }).click();
  await saveMenu(page, "はじめから");
  const confirm = page.getByRole("alertdialog", { name: "はじめからやり直す" });
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText("セーブを書き出す");
  // やめれば何も変わらない
  await confirm.getByRole("button", { name: "やめる" }).click();
  await expect(confirm).toBeHidden();
  expect(await page.evaluate(() => window.__ugf!.game.state.depth)).toBe(77);

  await saveMenu(page, "はじめから");
  await confirm.getByRole("button", { name: "はじめからやり直す" }).click();
  await expect(confirm).toBeHidden();
  await expect(page.getByText("はじめからやり直しました")).toBeVisible();
  const now = await page.evaluate(() => {
    const s = window.__ugf!.game.state;
    return { depth: s.depth, machines: s.machines.length };
  });
  expect(now).toEqual({ depth: 0, machines: 0 });
  // 本体は新しいゲーム、前の工場はスナップショットに残っている
  const main = await page.evaluate((k) => localStorage.getItem(k), MAIN_SAVE_KEY);
  expect(JSON.parse(JSON.parse(main!).data).depth).toBe(0);
  await expect
    .poll(async () => (await snapshotStates(page)).some((s) => s.money === 4321 && s.depth === 77))
    .toBe(true);
  // 前の工場は、間引かれない場所にも取ってある
  const kept = await page.evaluate(() => localStorage.getItem("ugf.save.beforeReset"));
  expect(JSON.parse(JSON.parse(kept!).data)).toMatchObject({ money: 4321, depth: 77 });

  // すぐにもう一度「はじめから」をしても、取ってある工場（こちらのほうが進んでいる）は消えない
  await saveMenu(page, "はじめから");
  await expect(confirm).toContainText("そのまま取っておきます");
  await confirm.getByRole("button", { name: "はじめからやり直す" }).click();
  await expect(confirm).toBeHidden();
  const stillKept = await page.evaluate(() => localStorage.getItem("ugf.save.beforeReset"));
  expect(JSON.parse(JSON.parse(stillKept!).data)).toMatchObject({ money: 4321, depth: 77 });

  // 何度か読み込み直しても（読み込むたびにスナップショットが増える）、戻せる
  for (let i = 0; i < 3; i++) {
    await page.reload();
    await boot(page);
    expect(await page.evaluate(() => window.__ugf!.game.state.depth)).toBe(0);
  }
  await saveMenu(page, "やり直す前の工場に戻す");
  const restore = page.getByRole("alertdialog", { name: "やり直す前の工場に戻す" });
  await expect(restore).toBeVisible();
  await restore.getByRole("button", { name: "戻す", exact: true }).click();
  await expect(restore).toBeHidden();
  await expect(page.getByText("やり直す前の工場に戻しました")).toBeVisible();
  const back = await page.evaluate(() => {
    const s = window.__ugf!.game.state;
    return { money: s.money, depth: s.depth };
  });
  expect(back.depth).toBe(77);
  expect(back.money).toBeGreaterThanOrEqual(4321);
  // 本体にも書かれていて、読み込み直しても戻ったまま。取っておいた工場も残る
  await page.reload();
  await boot(page);
  expect(await page.evaluate(() => window.__ugf!.game.state.depth)).toBe(77);
  expect(await page.evaluate(() => localStorage.getItem("ugf.save.beforeReset"))).not.toBeNull();
});

test("a save from before the rebalance shows a one-time notice that offers starting over", async ({
  page,
}) => {
  // 公開した最初の版（7559537）で遊んだセーブ（バランスの印が無い）
  const v1 = readFileSync("src/save/__fixtures__/v1-save.json", "utf8");
  await page.addInitScript(
    ({ key, text }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem(key, text);
        sessionStorage.setItem("seeded", "1");
      }
    },
    { key: MAIN_SAVE_KEY, text: v1 },
  );
  await boot(page);
  const notice = page.getByRole("dialog", { name: "バランスを大きく調整しました" });
  await expect(notice).toBeVisible();
  // 進みはそのまま読めている
  expect(await page.evaluate(() => window.__ugf!.game.state.machines.length)).toBeGreaterThan(100);
  // お知らせから「はじめから」の確認へ行ける（やめても戻らない）
  await notice.getByRole("button", { name: "はじめからやり直す…" }).click();
  const confirm = page.getByRole("alertdialog", { name: "はじめからやり直す" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "やめる" }).click();
  await expect(notice).toBeHidden();
  await expect(confirm).toBeHidden();

  // 読んだ印は保存され、読み込み直しても出ない
  await page.reload();
  await expect(page.getByTestId("money")).toBeVisible();
  await page.waitForFunction(() => !!window.__ugf?.map);
  await page.waitForTimeout(300);
  await expect(notice).toBeHidden();
  expect(await page.evaluate(() => window.__ugf!.game.state.balanceRev)).toBe(1);
  expect(await page.evaluate(() => window.__ugf!.game.state.machines.length)).toBeGreaterThan(100);
});
