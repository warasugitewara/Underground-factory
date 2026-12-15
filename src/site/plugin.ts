// 案内のページを書き出す Vite のプラグイン。
// - ビルド：dist/guide/index.html などを静的な HTML として足す（JS なしで中身が読める）
// - 開発サーバー：同じパスで、開くたびに作り直して返す（CHANGELOG.md の編集がすぐ見える）
// 更新履歴の「開発の記録」は、ビルドした場所の git から読む。git が無い・浅い複製のときは、
// 読めた分だけ（無ければ「GitHub の記録で見られます」の案内だけ）になる。
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";
import { parseGitLog } from "./changelog";
import { buildAll, buildCrawlFiles, buildPage, type SiteSources } from "./pages";
import { canonicalUrl, matchPage } from "./site";

function git(root: string, args: string[]): string | null {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

export function readSources(root: string): SiteSources {
  let changelogMd = "";
  try {
    changelogMd = readFileSync(join(root, "CHANGELOG.md"), "utf8");
  } catch {
    changelogMd = "";
  }
  const log = git(root, [
    "log",
    "--no-merges",
    "-n",
    "600",
    "--date=short",
    "--format=%H%x1f%ad%x1f%s",
    "HEAD",
  ]);
  const head = git(root, ["rev-parse", "HEAD"])?.trim() || null;
  return { changelogMd, commits: log === null ? null : parseGitLog(log), head };
}

export function sitePages(): Plugin {
  let base = "/";
  let root = process.cwd();
  return {
    name: "ugf-site-pages",
    configResolved(c) {
      base = c.base;
      root = c.root;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const page = matchPage(req.url, base);
        if (!page) return next();
        res.setHeader("Content-Type", "text/html; charset=utf-8");
        res.end(buildPage(page.id, base, readSources(root)));
      });
    },
    // ゲームのページ（index.html）にも正しい住所を書く（新しい住所に出すビルドのときだけ）
    transformIndexHtml() {
      const href = canonicalUrl(base);
      if (!href) return [];
      return [
        { tag: "link", attrs: { rel: "canonical", href }, injectTo: "head" },
        { tag: "meta", attrs: { property: "og:url", content: href }, injectTo: "head" },
      ];
    },
    generateBundle() {
      for (const p of buildAll(base, readSources(root))) {
        this.emitFile({ type: "asset", fileName: p.fileName, source: p.html });
      }
      for (const f of buildCrawlFiles(base)) {
        this.emitFile({ type: "asset", fileName: f.fileName, source: f.text });
      }
    },
  };
}
