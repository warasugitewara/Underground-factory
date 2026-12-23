import { describe, it, expect } from "vite-plus/test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { KIND_LABEL, inline, parseGitLog, parseSummary } from "./changelog";
import { machinesUnlockedAt } from "./guide";
import { buildAll, buildPage, type SiteSources } from "./pages";
import { LOCAL_KEYS, SNAPSHOT_DB } from "./privacy";
import { PAGES, REPO_URL, joinBase, matchPage } from "./site";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..");
const ROOT = join(SRC, "..");

function files(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== "__fixtures__" && e.name !== "site") out.push(...files(p));
    } else if (/\.(ts|svelte)$/.test(e.name) && !e.name.endsWith(".test.ts")) out.push(p);
  }
  return out;
}

const SRCS: SiteSources = {
  changelogMd: "## 2026-12-13 見出し\n- 新しいこと <b>\n- **強い** `code`\n",
  commits: [
    { sha: "a".repeat(40), date: "2026-12-13", subject: "add a thing", kind: "feat" },
    { sha: "b".repeat(40), date: "2026-12-12", subject: "fix <a thing>", kind: "fix" },
  ],
  head: "c".repeat(40),
};

describe("site paths", () => {
  it("joins the base with one slash", () => {
    expect(joinBase("/", "guide/")).toBe("/guide/");
    expect(joinBase("/Underground-factory/", "guide/")).toBe("/Underground-factory/guide/");
    expect(joinBase("/sub", "/about/")).toBe("/sub/about/");
    expect(joinBase("/x/")).toBe("/x/");
  });
  it("matches page urls with or without the slash and index.html", () => {
    const b = "/Underground-factory/";
    expect(matchPage("/Underground-factory/guide/", b)?.id).toBe("guide");
    expect(matchPage("/Underground-factory/privacy", b)?.id).toBe("privacy");
    expect(matchPage("/Underground-factory/about/index.html?x=1", b)?.id).toBe("about");
    expect(matchPage("/Underground-factory/", b)).toBeNull();
    expect(matchPage("/guide/", b)).toBeNull();
    expect(matchPage(undefined, b)).toBeNull();
  });
});

describe("changelog summary", () => {
  it("reads dated sections and their items, skipping comments", () => {
    const md = `# 更新履歴
<!--
## 2000-01-01 ここはコメント
- 出ない
-->
説明の行
## 2026-12-13 都市
- ひとつめ
  つづき
- ふたつめ

## 2026-12-09
* 公開
`;
    expect(parseSummary(md)).toEqual([
      { date: "2026-12-13", title: "都市", items: ["ひとつめつづき", "ふたつめ"] },
      { date: "2026-12-09", title: "", items: ["公開"] },
    ]);
  });
  it("escapes html and keeps only bold and code", () => {
    expect(inline("<b>x</b> **強** `y`")).toBe(
      "&lt;b&gt;x&lt;/b&gt; <strong>強</strong> <code>y</code>",
    );
  });
  it("the repository CHANGELOG.md parses, newest first, every section has items", () => {
    const rel = parseSummary(readFileSync(join(ROOT, "CHANGELOG.md"), "utf8"));
    expect(rel.length).toBeGreaterThan(2);
    for (const r of rel) expect(r.items.length).toBeGreaterThan(0);
    const dates = rel.map((r) => r.date);
    expect([...dates].sort().reverse()).toEqual(dates);
  });
});

describe("git log", () => {
  const line = (sha: string, subject: string) => `${sha}\x1f2026-12-13\x1f${subject}`;
  it("keeps player-facing commits, labels them and strips the prefix", () => {
    const log = [
      line("1".repeat(40), "feat(core): ore processing stages"),
      line("2".repeat(40), "docs: record the merge"),
      line("3".repeat(40), "test(e2e): something"),
      line("4".repeat(40), "Merge branch x"),
      line("5".repeat(40), "トロッコにアニメーションをつける"),
      line("6".repeat(40), "balance: iron hardness"),
      line("7".repeat(40), "決定事項メモにワームを足す"),
      line("8".repeat(40), "perf(map): place machines only when they change"),
      line("9".repeat(40), "README を書き直す"),
      "garbage",
      "",
    ].join("\n");
    const c = parseGitLog(log);
    expect(c.map((x) => [x.sha[0], x.kind, x.subject])).toEqual([
      ["1", "feat", "ore processing stages"],
      ["5", "other", "トロッコにアニメーションをつける"],
      ["6", "balance", "iron hardness"],
      ["8", "perf", "place machines only when they change"],
    ]);
    for (const k of c) expect(KIND_LABEL[k.kind]).toBeTruthy();
  });
  it("stops at the limit", () => {
    const log = Array.from({ length: 10 }, (_, i) =>
      line(String(i).repeat(40), `feat: x${i}`),
    ).join("\n");
    expect(parseGitLog(log, 3)).toHaveLength(3);
  });
});

describe("pages", () => {
  const base = "/Underground-factory/";
  it("builds one file per page under its path", () => {
    expect(buildAll(base, SRCS).map((p) => p.fileName)).toEqual(
      PAGES.map((p) => `${p.path}index.html`),
    );
  });
  it("every page links the game, every other page and marks itself current", () => {
    for (const p of PAGES) {
      const html = buildPage(p.id, base, SRCS);
      expect(html).toContain(`<html lang="ja">`);
      expect(html).toContain(`href="${base}"`);
      for (const q of PAGES) expect(html).toContain(`href="${base}${q.path}"`);
      expect(html).toContain(`href="${base}${p.path}" aria-current="page"`);
      expect(html.slice(html.indexOf("<body>")).match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).toContain(`<h1>${p.title}</h1>`);
      expect(html).not.toContain("undefined");
      expect(html).not.toContain("NaN");
    }
  });
  it("the changelog shows the summary, escaped commits linked to GitHub, and the built commit", () => {
    const html = buildPage("changelog", base, SRCS);
    expect(html).toContain("2026年12月13日");
    expect(html).toContain("新しいこと &lt;b&gt;");
    expect(html).toContain("<strong>強い</strong>");
    expect(html).toContain(`${REPO_URL}/commit/${"a".repeat(40)}`);
    expect(html).toContain("fix &lt;a thing&gt;");
    expect(html).toContain(`${REPO_URL}/commit/${"c".repeat(40)}`);
  });
  it("the changelog still renders when git could not be read", () => {
    const html = buildPage("changelog", base, { ...SRCS, commits: null, head: null });
    expect(html).toContain("開発の記録を読めませんでした");
    expect(html).toContain(`${REPO_URL}/commits/main`);
  });
  it("the guide names the machines each layer unlocks", () => {
    expect(machinesUnlockedAt(50)).toContain("精錬炉");
    const html = buildPage("guide", base, SRCS);
    expect(html).toContain("古代遺跡");
    expect(html).toContain("1,200m〜");
  });
  it("the privacy policy carries the AdSense disclosures", () => {
    const html = buildPage("privacy", base, SRCS);
    expect(html).toContain("Cookie");
    expect(html).toContain("https://www.google.com/settings/ads");
    expect(html).toContain("aboutads.info");
    expect(html).toContain("policies.google.com/technologies/partner-sites");
    expect(html).toContain("制定日");
    expect(html).toContain("mailto:contact@warasugi.com");
  });
  it("the operator page names warasugi and the contact address", () => {
    const html = buildPage("about", base, SRCS);
    expect(html).toContain("warasugi（個人）");
    expect(html).toContain('href="mailto:contact@warasugi.com"');
    expect(html).toContain("建築コミュニティ「IRAQ」");
  });
});

describe("privacy policy matches the code", () => {
  it("lists every ugf.* localStorage key the game uses, and no other", () => {
    const used = new Set<string>();
    for (const f of files(SRC)) {
      for (const m of readFileSync(f, "utf8").matchAll(/["'](ugf\.[a-zA-Z.]+)["']/g))
        used.add(m[1]!);
    }
    expect(used.size).toBeGreaterThan(4);
    expect(LOCAL_KEYS.map((k) => k.key).sort()).toEqual([...used].sort());
  });
  it("names the IndexedDB the snapshots use", () => {
    const storage = readFileSync(join(SRC, "save", "storage.ts"), "utf8");
    expect(storage).toMatch(new RegExp(`createIndexedDbSnapshots\\(\\s*dbName = "${SNAPSHOT_DB}"`));
  });
});
