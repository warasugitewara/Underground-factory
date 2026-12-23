import { describe, expect, it } from "vite-plus/test";
import { hexToRgb, mapRgb, toHex } from "./color";

describe("color", () => {
  it("toHex keeps the leading zeros; hexToRgb reads the three channels", () => {
    expect(toHex(0x6b4a2e)).toBe("#6b4a2e");
    expect(toHex(0x00000f)).toBe("#00000f");
    expect(hexToRgb("#6b4a2e")).toEqual([0x6b, 0x4a, 0x2e]);
  });
  it("mapRgb changes each channel, rounds and stays inside 0..255", () => {
    expect(mapRgb("#102030", (v) => v * 1.5)).toBe("#183048");
    expect(mapRgb("#010203", (v) => v * 0.5)).toBe("#010102"); // 0.5 → 1、1、1.5 → 2
    expect(mapRgb("#80ff00", (v) => v * 3 - 1)).toBe("#ffff00");
  });
});
