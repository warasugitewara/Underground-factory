import { describe, it, expect } from "vite-plus/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const FORBIDDEN = [
  "from 'pixi.js'",
  'from "pixi.js"',
  "from 'svelte'",
  'from "svelte"',
  "window.",
  "document.",
  "localStorage",
  "indexedDB",
  "Date.now(",
];

describe("core purity", () => {
  it("core sources avoid DOM, pixi, svelte and Date.now", () => {
    const dir = import.meta.dirname;
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const src = readFileSync(join(dir, f), "utf8");
      for (const bad of FORBIDDEN) expect(src.includes(bad), `${f} contains ${bad}`).toBe(false);
    }
  });
});
