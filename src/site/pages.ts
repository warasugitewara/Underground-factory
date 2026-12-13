// 4つの案内のページを HTML にする（ビルドと開発サーバーの両方から呼ぶ）。
import { aboutBody } from "./about";
import { parseSummary, renderChangelogBody, type Commit } from "./changelog";
import { guideBody } from "./guide";
import { renderPage } from "./layout";
import { PRIVACY_ESTABLISHED, privacyBody } from "./privacy";
import { PAGES, type PageId } from "./site";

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
        updated: `制定日：${jaDate(PRIVACY_ESTABLISHED)}`,
      });
    case "about":
      return renderPage({ id, base, body: aboutBody(base) });
  }
}

export function buildAll(base: string, src: SiteSources): { fileName: string; html: string }[] {
  return PAGES.map((p) => ({ fileName: `${p.path}index.html`, html: buildPage(p.id, base, src) }));
}
