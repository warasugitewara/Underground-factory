import { describe, it, expect } from "vite-plus/test";
import { RATE_UNITS, RATE_UNIT_KEY, loadRateUnit, rateUnit, saveRateUnit } from "./rate-unit";

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    map: m,
  };
}

describe("rate unit (kept on this device, not in the save)", () => {
  it("offers /秒 and /時, starting at /秒", () => {
    expect(RATE_UNITS).toEqual(["sec", "hour"]);
    expect(rateUnit()).toBe("sec");
  });

  it("round-trips every choice", () => {
    for (const u of RATE_UNITS) {
      const store = memory();
      saveRateUnit(u, store);
      expect(store.map.get(RATE_UNIT_KEY)).toBe(u);
      expect(loadRateUnit(store)).toBe(u);
    }
  });

  it("falls back to /秒 for nothing stored or anything unknown", () => {
    expect(loadRateUnit(memory())).toBe("sec");
    for (const v of ["", "min", "HOUR", "null"]) {
      expect(loadRateUnit(memory({ [RATE_UNIT_KEY]: v })), v).toBe("sec");
    }
  });

  it("works without storage, or when storage throws", () => {
    expect(loadRateUnit(undefined)).toBe("sec");
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadRateUnit(broken)).toBe("sec");
    expect(() => saveRateUnit("hour", broken)).not.toThrow();
  });
});
