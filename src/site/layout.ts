// 案内のページの外枠：地上（ロゴとゲームへのボタン）・地層の帯・ナビ・フッター。
import { layers } from "../content/layers";
import { NOT_FOUND_CSS, notFoundScene } from "./notfound-art";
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
  return renderShell({
    base: o.base,
    current: o.id,
    title: page.title,
    description: page.description,
    canonical: canonicalUrl(o.base, page.path),
    noindex: false,
    main: `<h1>${escapeHtml(page.title)}</h1>
      ${o.lead ? `<p class="lead">${o.lead}</p>` : ""}
      ${o.body}
      ${o.updated ? `<p class="muted">${o.updated}</p>` : ""}`,
  });
}

/**
 * 知らないパスで出すページ（404.html）。Cloudflare では wrangler.jsonc の not_found_handling "404-page" で、
 * GitHub Pages ではそのまま、404 の状態コードと一緒に返る。どの深さのパスでも出るので、リンクは base からの絶対パス。
 * 検索結果には載せない（noindex、canonical なし）。
 */
export function renderNotFound(base: string): string {
  const game = joinBase(base);
  return renderShell({
    base,
    current: null,
    title: NOT_FOUND_TITLE,
    description: "お探しのページは見つかりませんでした。",
    canonical: null,
    noindex: true,
    css: NOT_FOUND_CSS,
    main: `<h1>${NOT_FOUND_TITLE}</h1>
      <p class="lead">お探しのページは、このあたりの地層には埋まっていないようです。</p>
      ${notFoundScene()}
      <p>住所が変わったか、打ち間違いかもしれません。<a href="${game}">ゲームのはじめのページ</a>から、遊ぶか案内のページを開いてください。</p>
      <p>以前の住所（GitHub Pages）で遊んでいたセーブは、以前の住所を開くと持って来られます。</p>
      <p><a class="play" href="${game}">ゲームを遊ぶ</a></p>`,
  });
}

export const NOT_FOUND_TITLE = "ページが見つかりません";

interface ShellOptions {
  base: string;
  /** ナビで「いまのページ」にする案内のページ（無ければ null）。 */
  current: PageId | null;
  title: string;
  description: string;
  canonical: string | null;
  noindex: boolean;
  /** <main> の中身。 */
  main: string;
  /** このページだけで使う CSS（共通の SITE_CSS のあとに足す）。 */
  css?: string;
}

function renderShell(o: ShellOptions): string {
  const nav = PAGES.map(
    (p) =>
      `<li><a href="${joinBase(o.base, p.path)}"${p.id === o.current ? ' aria-current="page"' : ""}>${escapeHtml(p.nav)}</a></li>`,
  ).join("");
  const footLinks = PAGES.map(
    (p) => `<li><a href="${joinBase(o.base, p.path)}">${escapeHtml(p.nav)}</a></li>`,
  ).join("");
  const game = joinBase(o.base);
  const canonical = o.canonical;
  return `<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(o.title)} | ${SITE_NAME}</title>
    <meta name="description" content="${escapeHtml(o.description)}" />
    ${o.noindex ? `<meta name="robots" content="noindex" />\n    ` : ""}${canonical ? `<link rel="canonical" href="${canonical}" />\n    <meta property="og:url" content="${canonical}" />\n    ` : ""}<meta property="og:type" content="website" />
    <meta property="og:site_name" content="${SITE_NAME}" />
    <meta property="og:title" content="${escapeHtml(o.title)} | ${SITE_NAME}" />
    <meta property="og:description" content="${escapeHtml(o.description)}" />
    <meta name="theme-color" content="#17140f" />
    <link rel="icon" href="data:," />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="${FONTS}" rel="stylesheet" />
    <style>${SITE_CSS}${o.css ?? ""}</style>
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
      ${o.main}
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
