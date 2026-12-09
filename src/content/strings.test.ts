import { describe, it, expect } from "vite-plus/test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ja } from "./strings";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..");
/** t("ui.…") / t('fever.…') / t("cat.…") の文字列リテラル。 */
const KEY_RE = /\bt\(\s*["']((?:ui|fever|cat)\.[^"'$]+)["']/g;

function files(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...files(p));
    else if (/\.(ts|svelte)$/.test(e.name) && !e.name.endsWith(".test.ts")) out.push(p);
  }
  return out;
}

describe("strings", () => {
  it("every ui.* / fever.* / cat.* key used by t() exists in ja", () => {
    const used = new Set<string>();
    for (const f of files(SRC)) {
      for (const m of readFileSync(f, "utf8").matchAll(KEY_RE)) used.add(m[1]!);
    }
    expect(used.size).toBeGreaterThan(50);
    const missing = [...used].filter((k) => !(k in ja));
    expect(missing).toEqual([]);
  });
});
