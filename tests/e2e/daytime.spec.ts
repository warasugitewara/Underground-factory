import { DAY_MS, GAME_HOUR_MS, START_HOUR } from "../../src/core/daytime";
import { bootWith, expect, test } from "./helpers";
import { mapCanvas } from "./map-helpers";

// 地上の昼夜（24 分で一日）：上の帯に日付と時刻が出て、地図の空が時間帯で変わる。
// 時刻は遊んだ時間＋留守の時間から出す（stats.playMs + stats.awayMs）。

/** 「n 日目の h 時」になる留守の時間。 */
const at = (day: number, hour: number) => (day - 1) * DAY_MS + (hour - START_HOUR) * GAME_HOUR_MS;

test("a new game shows day 1 in the morning", async ({ page, errors }) => {
  await bootWith(page, () => {});
  const clock = page.getByTestId("clock");
  await expect(clock).toContainText("1日目");
  await expect(clock).toContainText("朝");
  await expect(clock).toContainText(/0[78]:\d\d/);
  await expect(mapCanvas(page)).toHaveAttribute("data-daytime", "morning");
  expect(errors).toEqual([]);
});

test("the clock follows time played and time away, and the sky follows the clock", async ({
  page,
  errors,
}) => {
  await bootWith(page, (s) => {
    s.stats.awayMs = at(3, 12);
  });
  const clock = page.getByTestId("clock");
  await expect(clock).toContainText("3日目");
  await expect(clock).toContainText("昼");
  await expect(mapCanvas(page)).toHaveAttribute("data-daytime", "day");
  // 夜まで進める（地上の時計は遊んだ時間でも進む）
  await page.evaluate((ms) => {
    window.__ugf!.game.state.stats.playMs += ms;
  }, 10 * GAME_HOUR_MS);
  await expect(clock).toContainText("夜");
  await expect(mapCanvas(page)).toHaveAttribute("data-daytime", "night");
  expect(errors).toEqual([]);
});
