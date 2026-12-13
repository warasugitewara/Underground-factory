import { describe, it, expect } from "vite-plus/test";
import { formatCount, formatDepth, formatJa, formatDuration } from "./numbers";

describe("formatCount", () => {
  it("counts whole things: no decimals below 100, Japanese units above", () => {
    expect(formatCount(0)).toBe("0");
    expect(formatCount(15.9)).toBe("15");
    expect(formatCount(-3)).toBe("0");
    expect(formatCount(1234)).toBe(formatJa(1234));
    expect(formatCount(12_345)).toBe("1.23万");
  });
});

describe("formatJa", () => {
  it("below 1万 uses grouping and floors", () => {
    expect(formatJa(0)).toBe("0");
    expect(formatJa(9999)).toBe("9,999");
    expect(formatJa(1234.9)).toBe("1,234");
    expect(formatJa(12.34)).toBe("12.3");
    expect(formatJa(3.456)).toBe("3.45");
  });
  it("uses Japanese units with floor, 3 significant digits", () => {
    expect(formatJa(12345)).toBe("1.23万");
    expect(formatJa(123456)).toBe("12.3万");
    expect(formatJa(99999999)).toBe("9999万");
    expect(formatJa(5.5e8)).toBe("5.50億");
    expect(formatJa(1e12)).toBe("1.00兆");
    expect(formatJa(1e16)).toBe("1.00京");
    expect(formatJa(1e68)).toBe("1.00無量大数");
  });
  it("never rounds up across a display step (floor)", () => {
    expect(formatJa(99999999.9)).toBe("9999万");
    expect(formatJa(9.9999999999)).toBe("9.99");
    expect(formatJa(99.99999999)).toBe("99.9");
    expect(formatJa(0.999999999)).toBe("0.99");
    expect(formatJa(99999.9999)).toBe("9.99万");
    expect(formatJa(9.999999999e71)).toBe("9999無量大数");
    expect(formatJa(9.99999999999e72)).toBe("9.99e72");
  });
  it("keeps exact decimal inputs despite float error", () => {
    expect(formatJa(1.15)).toBe("1.15");
  });
  it("switches to exponent at 1e72", () => {
    expect(formatJa(1.5e72)).toBe("1.50e72");
  });
  it("never shows NaN or negatives", () => {
    expect(formatJa(Number.NaN)).toBe("0");
    expect(formatJa(-5)).toBe("0");
  });
});

describe("formatDuration", () => {
  it("formats h/m/s in Japanese", () => {
    expect(formatDuration(42_000)).toBe("42秒");
    expect(formatDuration(8 * 3600_000 + 5 * 60_000)).toBe("8時間5分");
  });
});

describe("formatDepth（深さを cm まで）", () => {
  it("cm まで切り捨てで、小数はいつも 2 桁", () => {
    expect(formatDepth(0)).toBe("0.00");
    expect(formatDepth(-1)).toBe("0.00");
    expect(formatDepth(Number.NaN)).toBe("0.00");
    expect(formatDepth(0.009)).toBe("0.00");
    expect(formatDepth(1.15)).toBe("1.15");
    expect(formatDepth(12.3)).toBe("12.30");
    expect(formatDepth(123.456)).toBe("123.45");
    expect(formatDepth(149.999)).toBe("149.99");
    expect(formatDepth(1234.5)).toBe("1,234.50");
  });
  it("同じ桁数のあいだは文字数が変わらない（数字の幅がガタつかない）", () => {
    const lens = new Set<number>();
    for (let m = 100; m < 1000; m += 0.37) lens.add(formatDepth(m).length);
    expect([...lens]).toEqual([6]);
  });
  it("とても深ければ formatJa に任せる", () => {
    expect(formatDepth(2e6)).toBe(formatJa(2e6));
  });
});
