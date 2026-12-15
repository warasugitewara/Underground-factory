// 案内のページの外枠：地上（ロゴとゲームへのボタン）・地層の帯・ナビ・フッター。
import { layers } from "../content/layers";
import { SITE_CSS } from "./style";
import {
  OWNER_NAME,
  PAGES,
  SITE_NAME,
  canonicalUrl,
  escapeHtml,
  joinBase,
  pageOf,
  type PageId,
} from "./site";

const FONTS =
  "https://fonts.googleapis.com/css2?family=DotGothic16&family=Zen+Kaku+Gothic+New:wght@400;700&display=swap";

export const hex = (n: number): string => `#${n.toString(16).padStart(6, "0")}`;

function strata(): string {
  const bands = layers.flatMap((l) => [hex(l.color), hex(l.colorAlt)]);
  return `<div class="strata" aria-hidden="true">${bands
    .map((c) => `<span style="background:${c}"></span>`)
    .join("")}</div>`;
}

export interface RenderOptions {
  id: PageId;
  base: string;
  /** <main> の中身（h1 の後ろ）。 */
  body: string;
  /** h1 の下の一行。 */
  lead?: string;
  /** 最終更新など、ページの下に出す一行。 */
  updated?: string;
}

export function renderPage(o: RenderOptions): string {
  const page = pageOf(o.id);
  const nav = PAGES.map(
    (p) =>
      `<li><a href="${joinBase(o.base, p.path)}"${p.id === o.id ? ' aria-current="page"' : ""}>${escapeHtml(p.nav)}</a></li>`,
  ).join("");
  const footLinks = PAGES.map(
    (p) => `<li><a href="${joinBase(o.base, p.path)}">${escapeHtml(p.nav)}</a></li>`,
  ).join("");
  const game = joinBase(o.base);
  const canonical = canonicalUrl(o.base, page.path);
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(page.title)} | ${SITE_NAME}</title>
    <meta name="description" content="${escapeHtml(page.description)}" />
    ${canonical ? `<link rel="canonical" href="${canonical}" />\n    <meta property="og:url" content="${canonical}" />\n    ` : ""}<meta property="og:type" content="website" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:title" content="${escapeHtml(page.title)} | ${SITE_NAME}" />
    <meta property="og:description" content="${escapeHtml(page.description)}" />
    <meta name="theme-color" content="#17140f" />
    <link rel="icon" href="data:," />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="${FONTS}" rel="stylesheet" />
    <style>${SITE_CSS}</style>
  </head>
  <body>
    <a class="skip" href="#main">本文へ移動</a>
    <header>
      <div class="surface">
        <div class="surface-inner">
          <a class="logo" href="${game}">${SITE_NAME}</a>
          <a class="play" href="${game}">ゲームを遊ぶ</a>
        </div>
      </div>
      ${strata()}
      <nav class="site-nav" aria-label="案内のページ"><ul>${nav}</ul></nav>
    </header>
    <main id="main">
      <h1>${escapeHtml(page.title)}</h1>
      ${o.lead ? `<p class="lead">${o.lead}</p>` : ""}
      ${o.body}
      ${o.updated ? `<p class="muted">${o.updated}</p>` : ""}
    </main>
    <footer>
      <div class="inner">
        <ul><li><a href="${game}">ゲームを遊ぶ</a></li>${footLinks}</ul>
        <span>© 2026 ${OWNER_NAME}</span>
      </div>
    </footer>
  </body>
</html>
`;
}
