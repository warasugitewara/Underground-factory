import { expect, test, type Page } from "@playwright/test";
import { CONTENT } from "../../src/content";
import { buyMachines } from "../../src/core/actions";
import { newGame } from "../../src/core/state";
import { encode } from "../../src/save/serialize";
import { MAIN_SAVE_KEY } from "../../src/save/storage";

// 鉱脈フィーバー：工程スペシャル（C1）と重ねがけ（C2）。地図の上の光る鉱脈をクリックしてつかまえる。

test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (r) => r.abort());
});

/** 運搬の機械が10台ある工場（工程スペシャルを引ける）をセーブとして置いてから開く。 */
async function bootFactory(page: Page): Promise<void> {
  const s = newGame(Date.now());
  s.guide.hidden = true;
  s.money = 1e6;
  expect(buyMachines(s, CONTENT, "belt", "topsoil", 10)).toBe(10);
  s.money = 0;
  s.fever.nextSpawnAt = s.now + 3_600_000; // 勝手には出さない
  const text = encode(s, s.now);
  await page.addInitScript(
    ([key, value]) => {
      if (sessionStorage.getItem("seeded")) return;
      localStorage.setItem(key!, value!);
      sessionStorage.setItem("seeded", "1");
    },
    [MAIN_SAVE_KEY, text],
  );
  await page.goto("/");
  await expect(page.getByTestId("money")).toBeVisible();
  await page.waitForFunction(() => !!window.__ugf?.map);
  await page.getByRole("button", { name: "採掘場へ移動" }).click();
}

/** 表土の真ん中に鉱脈を出し、描かれるのを待って、その画面の位置を返す。 */
async function placeSpot(page: Page): Promise<{ x: number; y: number }> {
  const p = await page.evaluate(async () => {
    const u = window.__ugf!;
    const s = u.game.state;
    s.fever.spot = { layer: "topsoil", u: 0.5, v: 0.5, expiresAt: s.now + 15_000 };
    // 前のつかまえでコンボの確率が当たると次の鉱脈が数秒後に早まる。勝手に出ないよう毎回遠ざける
    s.fever.nextSpawnAt = s.now + 3_600_000;
    const r = u.layout().layers.find((l) => l.id === "topsoil")!.rect;
    // 地図が鉱脈を描くまで2フレーム待つ
    await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    return u.toScreen({ x: Math.round(r.x + 0.5 * r.w), y: Math.round(r.y + 0.5 * r.h) });
  });
  expect(
    await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName ?? null, p),
  ).toBe("CANVAS");
  return p;
}

test("clicking veins can draw a stage special; its chip and the combo chip show", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await bootFactory(page);
  // 工程スペシャルは5回に1回ほど。出るまでつかまえる（60回で出ない確率は 0.8^60 ≈ 1e-6）
  let claimed = 0;
  for (let i = 0; i < 60; i++) {
    const p = await placeSpot(page);
    await page.mouse.click(p.x, p.y);
    const st = await page.evaluate(() => {
      const f = window.__ugf!.game.state.fever;
      return { spot: f.spot, specials: f.specials.length };
    });
    expect(st.spot).toBeNull(); // クリックでつかまえた
    claimed++;
    if (st.specials > 0) break;
  }
  const s = await page.evaluate(() => {
    const st = window.__ugf!.game.state;
    return {
      claims: st.stats.feversClaimed,
      specials: st.fever.specials,
      timed: new Set(st.fever.active.filter((f) => f.kind !== "lucky").map((f) => f.kind)).size,
      activeKinds: st.fever.active.map((f) => f.kind),
    };
  });
  expect(s.claims).toBe(claimed);
  expect(s.specials).toHaveLength(1);
  expect(s.specials[0]).toMatchObject({ stage: "transport", mul: 2 });
  // 古いページが読めるように、fever.active には3種類しか入らない
  for (const k of s.activeKinds) expect(["frenzy", "drillRush", "lucky"]).toContain(k);

  const chips = page.getByRole("list", { name: "発動中の効果" });
  await expect(chips.getByText(/^運搬スペシャル ×2　0:[0-3]\d$/)).toBeVisible();
  const n = 1 + s.timed;
  if (n >= 2) await expect(chips.getByText(`フィーバーコンボ ×${n}`)).toBeVisible();
  else await expect(chips.getByText(/フィーバーコンボ/)).toHaveCount(0);

  // 工程スペシャルの実績も付く（判定は毎ティック）
  await expect
    .poll(() => page.evaluate(() => window.__ugf!.game.state.achievements.includes("special-1")))
    .toBe(true);
  // コンボの演出（光の輪とかけら）が描かれ、消えるまで動かしても、エラーは出ない
  await page.waitForTimeout(1_000);
  expect(errors).toEqual([]);
});
