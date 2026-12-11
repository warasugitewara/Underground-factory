import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { advanceDepth, isUnlocked, unlockedLayers } from "./dig";
import { newGame } from "./state";

describe("advanceDepth", () => {
  it("crosses layer boundaries using each layer hardness", () => {
    const s = newGame(0);
    s.depth = 45;
    const [topsoil, bedrock] = CONTENT.layers.map((l) => l.hardness);
    // 表土の残り5mと、岩盤の5m
    const r = advanceDepth(s, CONTENT, 5 * topsoil! + 5 * bedrock!);
    expect(s.depth).toBeCloseTo(55);
    expect(r).toEqual(["bedrock"]);
  });
  it("stays within a layer and returns []", () => {
    const s = newGame(0);
    expect(advanceDepth(s, CONTENT, 10)).toEqual([]);
    expect(s.depth).toBe(10 / CONTENT.layers[0]!.hardness);
  });
  it("ignores non-finite or non-positive power", () => {
    const s = newGame(0);
    for (const p of [NaN, Infinity, -1, 0]) expect(advanceDepth(s, CONTENT, p)).toEqual([]);
    expect(s.depth).toBe(0);
  });
  it("keeps digging in the last layer", () => {
    const s = newGame(0);
    s.depth = 1e6;
    advanceDepth(s, CONTENT, 100);
    expect(s.depth).toBeGreaterThan(1e6);
  });
  it("can cross several layers at once", () => {
    const s = newGame(0);
    const r = advanceDepth(s, CONTENT, 1e9);
    expect(r.length).toBeGreaterThan(2);
    expect(Number.isFinite(s.depth)).toBe(true);
  });
});

describe("unlockedLayers / isUnlocked", () => {
  it("lists layers by depth", () => {
    const s = newGame(0);
    expect(unlockedLayers(s, CONTENT).map((l) => l.id)).toEqual(["topsoil"]);
    s.depth = 50;
    expect(unlockedLayers(s, CONTENT).map((l) => l.id)).toEqual(["topsoil", "bedrock"]);
  });
  it("evaluates unlock conditions", () => {
    const s = newGame(0);
    expect(isUnlocked(undefined, s)).toBe(true);
    expect(isUnlocked({ depth: 10 }, s)).toBe(false);
    s.depth = 10;
    expect(isUnlocked({ depth: 10 }, s)).toBe(true);
    expect(isUnlocked({ machine: { id: "drill", count: 1 } }, s)).toBe(false);
    s.machines.push({ id: 1, type: "drill", layer: "topsoil", slot: 0 });
    expect(isUnlocked({ machine: { id: "drill", count: 1 } }, s)).toBe(true);
    expect(isUnlocked({ blueprintUpgrade: "x" }, s)).toBe(false);
    s.blueprints.upgrades.push("x");
    expect(isUnlocked({ blueprintUpgrade: "x" }, s)).toBe(true);
    expect(isUnlocked({ achievements: 2 }, s)).toBe(false);
    s.achievements = ["earn-1k", "depth-50"];
    expect(isUnlocked({ achievements: 2 }, s)).toBe(true);
  });
});
