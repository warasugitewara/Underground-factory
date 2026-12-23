import type { GameState } from "../../src/core/types";
import { bootWith, buyButton, expect, place, shopRow, steady, test } from "./helpers";

// 鉱石処理（I1・Ruling AV）：移転したあと、設計図の「鉱石処理の研究」で開くエンドコンテンツ。

/** 2回目の工場の岩盤：採掘 4/秒（粉砕機1台で全部処理できる）、電力は足りている。 */
function secondRun(lab: boolean) {
  return (s: GameState) => {
    s.depth = 60;
    s.money = 1e9;
    s.stats.relocations = 1;
    s.blueprints.total = 30;
    s.blueprints.unspent = lab ? 10 : 30;
    if (lab) s.blueprints.upgrades = ["bp-ore-lab"];
    place(
      s,
      ["drill", "bedrock", 4],
      ["belt", "bedrock", 2],
      ["gen-coal", "bedrock", 3],
      ["ship-depot", "surface", 2],
    );
    steady(s);
  };
}

test("with 鉱石処理の研究, a crusher can be bought and the layer's line shows 処理：値段 ×2.0", async ({
  page,
}) => {
  await bootWith(page, secondRun(true));
  const line = page.locator('[data-process-line="bedrock"]');
  await expect(line).toHaveText("処理：値段 ×1.0");
  const row = shopRow(page, "crusher");
  await expect(row).toBeVisible();
  await expect(row).toContainText("粉砕機");
  await expect(row.locator("[data-effect]")).toHaveText(/^買うと \+[\d.,]+\/秒$/);
  await buyButton(row, "粉砕機").click();
  await expect(line).toHaveText("処理：値段 ×2.0");
  await expect(row).toContainText("×1");
});

test("before 鉱石処理の研究 there is no processing in the shop; the 転生 tab offers it", async ({
  page,
}) => {
  await bootWith(page, secondRun(false));
  await expect(page.locator(".hud-row[data-machine]").first()).toBeVisible();
  await expect(shopRow(page, "crusher")).toHaveCount(0);
  await expect(page.locator("[data-process-line]")).toHaveCount(0);
  await expect(page.locator("#hud-shop-body")).not.toContainText("粉砕機");
  await page.getByRole("tab", { name: "転生" }).click();
  const lab = shopRow(page, "bp-ore-lab");
  await expect(lab).toContainText("鉱石処理の研究");
  await buyButton(lab, "鉱石処理の研究").click();
  await page.getByRole("tab", { name: "機械" }).click();
  await expect(shopRow(page, "crusher")).toBeVisible();
  await expect(page.locator('[data-process-line="bedrock"]')).toHaveText("処理：値段 ×1.0");
});
