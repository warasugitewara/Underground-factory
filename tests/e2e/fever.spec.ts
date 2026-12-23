import type { Page } from "@playwright/test";
import { BALANCE } from "../../src/content/balance";
import { bootWith, expect, gameState, place, test } from "./helpers";
import { center, expectMapAt, layerBox, mapDrawn, type Pt } from "./map-helpers";

// 鉱脈フィーバー：工程スペシャル（C1）と重ねがけ（C2）。地図の上の光る鉱脈をクリックしてつかまえる。

/** 表土の真ん中に鉱脈を出し、描かれるのを待って、その画面の位置を返す。 */
async function placeSpot(page: Page): Promise<Pt> {
  await page.evaluate((lifetime) => {
    const s = window.__ugf!.game.state;
    s.fever.spot = { layer: "topsoil", u: 0.5, v: 0.5, expiresAt: s.now + lifetime };
    // 前のつかまえでコンボの確率が当たると次の鉱脈が数秒後に早まる。勝手に出ないよう毎回遠ざける
    s.fever.nextSpawnAt = s.now + 3_600_000;
  }, BALANCE.feverSpotLifetimeMs);
  await mapDrawn(page);
  const p = center(await layerBox(page, "topsoil"));
  await expectMapAt(page, p);
  return p;
}

test("clicking veins can draw a stage special; its chip and the combo chip show", async ({
  page,
  errors,
}) => {
  // 運搬の機械が10台ある工場（工程スペシャルを引ける）
  await bootWith(page, (s) => place(s, ["belt", "topsoil", 10]));
  await page.getByRole("button", { name: "採掘場へ移動" }).click();
  // 工程スペシャルは5回に1回ほど。出るまでつかまえる（60回で出ない確率は 0.8^60 ≈ 1e-6）
  let claimed = 0;
  for (let i = 0; i < 60; i++) {
    const p = await placeSpot(page);
    await page.mouse.click(p.x, p.y);
    const { fever } = await gameState(page);
    expect(fever.spot).toBeNull(); // クリックでつかまえた
    claimed++;
    if (fever.specials.length > 0) break;
  }
  const { fever, stats } = await gameState(page);
  expect(stats.feversClaimed).toBe(claimed);
  expect(fever.specials).toHaveLength(1);
  expect(fever.specials[0]).toMatchObject({ stage: "transport", mul: 2 });
  // 古いページが読めるように、fever.active には3種類しか入らない
  const kinds = fever.active.map((f) => f.kind);
  for (const k of kinds) expect(["frenzy", "drillRush", "lucky"]).toContain(k);

  const chips = page.getByRole("list", { name: "発動中の効果" });
  await expect(chips.getByText(/^運搬スペシャル ×2　0:[0-3]\d$/)).toBeVisible();
  // コンボの札の数：工程スペシャルと、時間で切れるフィーバーの種類
  const n = 1 + new Set(kinds.filter((k) => k !== "lucky")).size;
  if (n >= 2) await expect(chips.getByText(`フィーバーコンボ ×${n}`)).toBeVisible();
  else await expect(chips.getByText(/フィーバーコンボ/)).toHaveCount(0);

  // 工程スペシャルの実績も付く（判定は毎ティック）
  await expect.poll(async () => (await gameState(page)).achievements).toContain("special-1");
  // コンボの演出（光の輪とかけら）が描かれ、消えるまで動かしても、エラーは出ない
  await page.waitForTimeout(1_000);
  expect(errors).toEqual([]);
});
