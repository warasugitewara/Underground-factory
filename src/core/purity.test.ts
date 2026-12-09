import { describe, it, expect } from "vite-plus/test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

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
  "Math.random(",
];

/** dir 以下の .ts（テストを除く）をすべて集める。 */
function sources(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...sources(p));
    else if (e.name.endsWith(".ts") && !e.name.endsWith(".test.ts")) out.push(p);
  }
  return out;
}

describe("core purity", () => {
  it("core sources (recursively) avoid DOM, pixi, svelte, Date.now and Math.random", () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const files = sources(dir);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const bad of FORBIDDEN) {
        expect(src.includes(bad), `${relative(dir, f)} contains ${bad}`).toBe(false);
      }
    }
  });
});
