import { describe, it, expect } from "vite-plus/test";
import {
  MAP_NUMBERS_KEY,
  loadMapNumbers,
  saveMapNumbers,
  LAYER_SETTINGS_OPEN_KEY,
  loadLayerSettingsOpen,
  saveLayerSettingsOpen,
} from "./map-numbers";

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    map: m,
  };
}

describe("map numbers toggle (kept on this device, not in the save)", () => {
  it("is on by default and for anything unknown", () => {
    expect(loadMapNumbers(memory())).toBe(true);
    expect(loadMapNumbers(memory({ [MAP_NUMBERS_KEY]: "x" }))).toBe(true);
    expect(loadMapNumbers(undefined)).toBe(true);
  });
  it("round-trips off and on", () => {
    const store = memory();
    saveMapNumbers(false, store);
    expect(store.map.get(MAP_NUMBERS_KEY)).toBe("off");
    expect(loadMapNumbers(store)).toBe(false);
    saveMapNumbers(true, store);
    expect(loadMapNumbers(store)).toBe(true);
  });
  it("survives a store that throws", () => {
    const bad = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadMapNumbers(bad)).toBe(true);
    expect(() => saveMapNumbers(false, bad)).not.toThrow();
  });
});

describe("layer settings open (kept on this device)", () => {
  it("starts closed, remembers open and closed, and survives a store that throws", () => {
    const m = new Map<string, string>();
    const store = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
    };
    expect(loadLayerSettingsOpen(store)).toBe(false);
    saveLayerSettingsOpen(true, store);
    expect(m.get(LAYER_SETTINGS_OPEN_KEY)).toBe("open");
    expect(loadLayerSettingsOpen(store)).toBe(true);
    saveLayerSettingsOpen(false, store);
    expect(loadLayerSettingsOpen(store)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadLayerSettingsOpen(broken)).toBe(false);
    expect(() => saveLayerSettingsOpen(true, broken)).not.toThrow();
  });
});
