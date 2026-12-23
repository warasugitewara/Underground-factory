import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { digText, formatGain, gainEffect, waitText } from "./gain-text";
import { rateUnit, setRateUnit } from "./rate-unit";

const c = CONTENT;

describe("waitText", () => {
  it.each([
    [10, 0, 1, "あと10秒"],
    [10, 9.5, 1, "あと1秒"],
    [600, 0, 1, "あと10分"],
    [61, 0, 1, "あと2分"],
    [3 * 3600, 0, 1, "あと3時間"],
    [5_400, 0, 1, "あと2時間"],
    [3_600, 0, 1, "あと1時間"],
    [3_660, 0, 1, "あと2時間"], // 61分を「あと1時間」と短く言わない
    [1e9, 0, 1, undefined],
    [10, 0, 0, undefined],
    [10, 20, 1, undefined],
    [10, 0, Number.NaN, undefined],
  ])("cost %d, money %d, %d/秒 → %s", (cost, money, perSec, text) => {
    expect(waitText(cost, money, perSec)).toBe(text);
  });
});

describe("gainEffect: one-off upgrades", () => {
  it("names each kind of gain", () => {
    const g = { money: 0, meters: 0, power: 0, click: 0, reason: null };
    expect(gainEffect({ ...g, money: 1234 }, c)).toEqual({ text: "買うと +1,234/秒", tone: "up" });
    expect(gainEffect({ ...g, click: 2 }, c)).toEqual({ text: "クリック1回 +2.00 G", tone: "up" });
    expect(gainEffect({ ...g, meters: 0.5, reason: { kind: "dig" } }, c)).toEqual({
      text: "深さ +50.0cm/秒",
      tone: "info",
    });
    expect(gainEffect({ ...g, reason: { kind: "powerSpare" } }, c)).toEqual({
      text: "電力は足りている",
      tone: "flat",
    });
    expect(gainEffect({ ...g, reason: { kind: "smeltSpare" } }, c)?.text).toBe("精錬は足りている");
    expect(gainEffect({ ...g, reason: { kind: "shipSpare" } }, c)?.text).toBe("出荷は足りている");
    expect(gainEffect({ ...g, reason: { kind: "other" } }, c)?.text).toBe("いまは増えない");
    expect(gainEffect({ ...g, reason: { kind: "dig" } }, c)?.text).toBe(
      "深さが進む（お金は増えない）",
    );
    expect(gainEffect({ ...g, reason: { kind: "notPlaced" } }, c)?.text).toBe("まだ置いていない");
    expect(gainEffect({ ...g, reason: { kind: "powerRunsOut" } }, c)?.text).toBe(
      "電力が足りなくなる",
    );
    expect(
      gainEffect({ ...g, reason: { kind: "bottleneck", stage: "transport", layer: "bedrock" } }, c)
        ?.text,
    ).toBe("岩盤：運搬がボトルネック");
    expect(gainEffect({ ...g, reason: { kind: "together", stage: "transport" } }, c)?.text).toBe(
      "運搬も同じだけ詰まっている（一緒に増やす）",
    );
    expect(
      gainEffect({ ...g, reason: { kind: "together", stage: "mine", layer: "bedrock" } }, c)?.text,
    ).toBe("岩盤：採掘も同じだけ詰まっている（一緒に増やす）");
    expect(gainEffect({ ...g, money: 0.004567 }, c)?.text).toBe("買うと +0.00456/秒");
    expect(gainEffect(g, c)).toBeUndefined();
  });
});

describe("digText in /秒 (default): unit by size, floored to 3 digits", () => {
  it.each([
    [2, "深さ +2.00m/秒"],
    [1, "深さ +1.00m/秒"],
    [0.999, "深さ +99.9cm/秒"],
    [0.01, "深さ +1.00cm/秒"],
    [0.005, "深さ +5.00mm/秒"],
    [0.0138, "深さ +1.38cm/秒"],
    [0.00138, "深さ +1.38mm/秒"],
    [3e-4, "深さ +0.300mm/秒"],
    [8.83e-5, "深さ +0.0883mm/秒"],
    [1.38e-5, "深さ +0.0138mm/秒"],
    [1.23e-7, "深さ +0.000123mm/秒"],
    [1e-6, "深さ +0.00100mm/秒"],
  ])("%d m/秒 → %s", (mps, text) => {
    expect(digText(mps)).toBe(text);
  });

  it("never rounds up", () => {
    expect(digText(0.0099999)).toBe("深さ +9.99mm/秒");
  });
});

describe("digText: depth gain in the chosen time unit, floored to 3 digits", () => {
  it.each([
    [2, "深さ +2.00m/秒", "深さ +7,200m/時"],
    [1, "深さ +1.00m/秒", "深さ +3,600m/時"],
    [0.5, "深さ +50.0cm/秒", "深さ +1,800m/時"],
    [0.005, "深さ +5.00mm/秒", "深さ +18.0m/時"],
    [3e-4, "深さ +0.300mm/秒", "深さ +1.08m/時"],
    [8.83e-5, "深さ +0.0883mm/秒", "深さ +31.7cm/時"],
    [7.07e-6, "深さ +0.00707mm/秒", "深さ +2.54cm/時"],
    [1e-6, "深さ +0.00100mm/秒", "深さ +3.60mm/時"],
    [6.3e-7, "深さ +0.000630mm/秒", "深さ +2.26mm/時"],
  ])("%d m/秒 → %s / %s", (mps, sec, hour) => {
    expect(digText(mps, "sec")).toBe(sec);
    expect(digText(mps, "hour")).toBe(hour);
  });

  it("defaults to /秒 and follows the chosen unit", () => {
    expect(rateUnit()).toBe("sec");
    expect(digText(0.005)).toBe("深さ +5.00mm/秒");
    setRateUnit("hour");
    try {
      expect(digText(0.005)).toBe("深さ +18.0m/時");
    } finally {
      setRateUnit("sec");
    }
  });

  it("never rounds up", () => {
    // 0.0019999… m/秒 × 3600 = 7.19999… m/時、×1000 = 1.99999… mm/秒
    expect(digText(0.0019999999, "hour")).toBe("深さ +7.19m/時");
    expect(digText(0.0019999999, "sec")).toBe("深さ +1.99mm/秒");
  });
});

describe("formatGain", () => {
  it.each([
    [1234, "1,234"],
    [0.019, "0.01"],
    [0.009999, "0.00999"],
    [0.004567, "0.00456"],
    [0.001, "0.00100"],
    [0, "0"],
  ])("%d → %s", (n, text) => {
    expect(formatGain(n)).toBe(text);
  });
});
