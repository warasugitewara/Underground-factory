import { describe, it, expect } from "vite-plus/test";
import { CONTENT, t } from "../content";
import { digSaveEffect, nextLayerText } from "./next-layer";

const second = CONTENT.layers[1]!;
const name = t(second.nameKey);

describe("time to the next layer in the top bar", () => {
  it("remaining metres over the dig rate, like the shop's waits (rounded up)", () => {
    expect(nextLayerText(0, CONTENT, second.startDepth / 30)).toBe(`${name}まで あと30秒`);
    expect(nextLayerText(0, CONTENT, second.startDepth / 30.2)).toBe(`${name}まで あと31秒`);
    expect(nextLayerText(0, CONTENT, second.startDepth / 600)).toBe(`${name}まで あと10分`);
    expect(nextLayerText(0, CONTENT, second.startDepth / (3600 * 2.5))).toBe(
      `${name}まで あと3時間`,
    );
    // 途中まで掘っていれば残りの分だけ
    expect(nextLayerText(second.startDepth / 2, CONTENT, second.startDepth / 60)).toBe(
      `${name}まで あと30秒`,
    );
    // 層のちょうど境目なら、その次の層
    const third = CONTENT.layers[2]!;
    expect(nextLayerText(second.startDepth, CONTENT, 1)).toContain(`${t(third.nameKey)}まで`);
  });
  it("no dig rate: dig with diggers", () => {
    expect(nextLayerText(0, CONTENT, 0)).toBe(`${name}まで：掘削機で進む`);
    expect(nextLayerText(0, CONTENT, Number.NaN)).toBe(`${name}まで：掘削機で進む`);
  });
  it("hidden past the last layer", () => {
    const last = CONTENT.layers[CONTENT.layers.length - 1]!;
    expect(nextLayerText(last.startDepth, CONTENT, 5)).toBeNull();
    expect(nextLayerText(last.startDepth + 1e6, CONTENT, 0)).toBeNull();
  });
});

describe("digSaveEffect: time to the next layer, before to after", () => {
  const D = second.startDepth;
  it("shows before to after with the top bar's time format", () => {
    expect(digSaveEffect(0, CONTENT, D / 1800, D / 1800)?.text).toBe(`${name}まで あと30分→15分`);
    expect(digSaveEffect(0, CONTENT, D / 1800, D / 1800)?.tone).toBe("info");
  });
  it("rate 0: only the after time", () => {
    expect(digSaveEffect(0, CONTENT, 0, D / 600)?.text).toBe(`${name}まで あと10分`);
  });
  it("hidden when both format to the same text", () => {
    expect(digSaveEffect(0, CONTENT, D / 36_000, D / 1e9)).toBeUndefined();
  });
  it("hidden past the last layer or without a dig gain", () => {
    const last = CONTENT.layers[CONTENT.layers.length - 1]!;
    expect(digSaveEffect(last.startDepth, CONTENT, 1, 1)).toBeUndefined();
    expect(digSaveEffect(0, CONTENT, 1, 0)).toBeUndefined();
  });
});
