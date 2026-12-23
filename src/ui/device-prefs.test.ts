import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { choicePref } from "./device-prefs";

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    map: m,
  };
}

describe("choicePref (a choice kept on this device)", () => {
  const size = choicePref<number | "all">("test.size", [1, 20, "all"], 20);
  const open = choicePref("test.open", [true, false], true, (v) => (v ? "open" : "closed"));

  it("stores each choice as its text and reads it back, also a false one", () => {
    const store = memory();
    size.save("all", store);
    open.save(false, store);
    expect(Object.fromEntries(store.map)).toEqual({ "test.size": "all", "test.open": "closed" });
    expect(size.load(store)).toBe("all");
    expect(open.load(store)).toBe(false);
  });

  it("falls back for nothing stored, unknown text and a store that throws", () => {
    expect(size.load(memory())).toBe(20);
    expect(size.load(memory({ "test.size": "2" }))).toBe(20);
    expect(open.load(memory({ "test.open": "false" }))).toBe(true);
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(size.load(broken)).toBe(20);
    expect(() => size.save(1, broken)).not.toThrow();
  });

  describe("without a store", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("uses the localStorage there is at the time of the call", () => {
      const store = memory();
      vi.stubGlobal("localStorage", store);
      size.save(1);
      expect(store.map.get("test.size")).toBe("1");
      expect(size.load()).toBe(1);
      vi.stubGlobal("localStorage", undefined);
      expect(size.load()).toBe(20);
      expect(() => size.save(1)).not.toThrow();
    });
  });
});
