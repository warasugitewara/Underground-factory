import { describe, it, expect } from "vite-plus/test";
import { BUY_AMOUNTS, BUY_AMOUNT_KEY, loadBuyAmount, saveBuyAmount } from "./buy-amount";

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    map: m,
  };
}

describe("buy amount (kept on this device, not in the save)", () => {
  it("offers ×1, ×10, ×100 and max", () => {
    expect(BUY_AMOUNTS).toEqual([1, 10, 100, "max"]);
  });

  it("round-trips every choice", () => {
    for (const a of BUY_AMOUNTS) {
      const store = memory();
      saveBuyAmount(a, store);
      expect(store.map.get(BUY_AMOUNT_KEY)).toBe(String(a));
      expect(loadBuyAmount(store)).toBe(a);
    }
  });

  it("falls back to ×1 for nothing stored or anything unknown", () => {
    expect(loadBuyAmount(memory())).toBe(1);
    for (const v of ["", "5", "MAX", "1e3", "null"]) {
      expect(loadBuyAmount(memory({ [BUY_AMOUNT_KEY]: v })), v).toBe(1);
    }
  });

  it("works without storage, or when storage throws", () => {
    expect(loadBuyAmount(undefined)).toBe(1);
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(loadBuyAmount(broken)).toBe(1);
    expect(() => saveBuyAmount(10, broken)).not.toThrow();
  });
});
