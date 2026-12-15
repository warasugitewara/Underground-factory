// 4つの案内のページを HTML にする（ビルドと開発サーバーの両方から呼ぶ）。
import { aboutBody } from "./about";
import { parseSummary, renderChangelogBody, type Commit } from "./changelog";
import { guideBody } from "./guide";
import { renderNotFound, renderPage } from "./layout";
import { PRIVACY_ESTABLISHED, PRIVACY_REVISED, privacyBody } from "./privacy";
import { PAGES, SITE_URL, canonicalUrl, type PageId } from "./site";

export interface SiteSources {
  /** CHANGELOG.md の中身（無ければ空）。 */
  changelogMd: string;
  /** git の記録（読めなければ null）。 */
  commits: Commit[] | null;
  /** ビルドしたコミット（分からなければ null）。 */
  head: string | null;
}

const jaDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}年${m}月${d}日`;
};

export function buildPage(id: PageId, base: string, src: SiteSources): string {
  switch (id) {
    case "guide":
      return renderPage({
        id,
        base,
        lead: "はじめの数分の流れと、工場を大きくしていくためのしくみとヒントです。",
        body: guideBody(),
      });
    case "changelog":
      return renderPage({
        id,
        base,
        lead: "これまでに変わったことの記録です。",
        body: renderChangelogBody({
          releases: parseSummary(src.changelogMd),
          commits: src.commits,
          head: src.head,
        }),
      });
    case "privacy":
      return renderPage({
        id,
        base,
        lead: "当サイトが扱う情報と、広告・Cookie についての説明です。",
        body: privacyBody(base),
        updated: `制定日：${jaDate(PRIVACY_ESTABLISHED)}　改定日：${jaDate(PRIVACY_REVISED)}`,
      });
    case "about":
      return renderPage({ id, base, body: aboutBody(base) });
  }
}

export function buildAll(base: string, src: SiteSources): { fileName: string; html: string }[] {
  return [
    ...PAGES.map((p) => ({ fileName: `${p.path}index.html`, html: buildPage(p.id, base, src) })),
    // 知らないパスのページ（Cloudflare は not_found_handling "404-page"、GitHub Pages はそのまま使う）
    { fileName: "404.html", html: renderNotFound(base) },
  ];
}

/**
 * 検索エンジン向けのファイル（robots.txt と sitemap.xml）。新しい住所に出すビルド（base "/"）のときだけ作る。
 * サイトは知らないパスにもゲームのページを返す（wrangler.jsonc の single-page-application）ので、
 * 置かないと /robots.txt にも HTML が返ってしまう。
 */
export function buildCrawlFiles(base: string): { fileName: string; text: string }[] {
  if (canonicalUrl(base) === null) return [];
  const urls = [canonicalUrl(base)!, ...PAGES.map((p) => canonicalUrl(base, p.path)!)];
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc></url>`).join("\n")}
</urlset>
`;
  const robots = `User-agent: *
Allow: /

Sitemap: ${SITE_URL}sitemap.xml
`;
  return [
    { fileName: "robots.txt", text: robots },
    { fileName: "sitemap.xml", text: sitemap },
  ];
}
