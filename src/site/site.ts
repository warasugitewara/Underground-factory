// ゲームの外にある案内のページ（遊び方・更新履歴・プライバシーポリシー・運営者情報）の共通の決まり。
// ページはビルドのときに静的な HTML として書き出す（広告の審査や検索は、ページの中身を JS なしで読むため）。

export const SITE_NAME = "地下工場クリッカー";
export const REPO_URL = "https://github.com/warasugitewara/Underground-factory";
export const OWNER_NAME = "warasugi";
export const OWNER_GITHUB = "https://github.com/warasugitewara";
/** お問い合わせ先（本人が決めたもの、2026-12-13）。 */
export const CONTACT_EMAIL = "contact@warasugi.com";
/**
 * サイトの住所（本人が決めたもの、2026-12-14）。Cloudflare Workers の静的アセットで、ルート（base "/"）に置く。
 * canonical・og:url・sitemap.xml はこの住所で書く。
 */
export const SITE_URL = "https://dig.warasugi.com/";
/** 前の住所（GitHub Pages）。移行のあとは「引っ越しました」のページになる（deploy/github-pages-moved）。 */
export const OLD_SITE_URL = "https://warasugitewara.github.io/Underground-factory/";

export type PageId = "guide" | "changelog" | "privacy" | "about";

export interface PageDef {
  id: PageId;
  /** base からのパス（末尾は /）。書き出すファイルは `${path}index.html`。 */
  path: string;
  /** ナビとリンクの短い名前。 */
  nav: string;
  /** ページの見出しと <title>。 */
  title: string;
  /** 検索結果などに出る説明（meta description）。 */
  description: string;
}

export const PAGES: readonly PageDef[] = [
  {
    id: "guide",
    path: "guide/",
    nav: "遊び方",
    title: "遊び方・攻略",
    description:
      "地下工場クリッカーの遊び方。掘る・機械を買う・工場のラインをつなぐ・猫の世話・移転まで、はじめの数分の流れと各層の攻略のヒント。",
  },
  {
    id: "changelog",
    path: "changelog/",
    nav: "更新履歴",
    title: "更新履歴",
    description:
      "地下工場クリッカーの更新履歴。日本語のざっくりした要約と、GitHub の開発の記録を載せています。",
  },
  {
    id: "privacy",
    path: "privacy/",
    nav: "プライバシーポリシー",
    title: "プライバシーポリシー",
    description:
      "地下工場クリッカーのプライバシーポリシー。端末に保存する情報、外部サービス、広告と Cookie について。",
  },
  {
    id: "about",
    path: "about/",
    nav: "運営者情報",
    title: "運営者情報",
    description: "地下工場クリッカーの運営者情報とお問い合わせ先。",
  },
];

export function pageOf(id: PageId): PageDef {
  const p = PAGES.find((x) => x.id === id);
  if (!p) throw new Error(`unknown page ${id}`);
  return p;
}

/** base（"/" や "/Underground-factory/"）の後ろにパスをつなぐ。base の末尾の / は1つにそろえる。 */
export function joinBase(base: string, path = ""): string {
  const b = base.endsWith("/") ? base : `${base}/`;
  return b + path.replace(/^\/+/, "");
}

/** リクエストのパスが案内のページなら、そのページ（"/guide"・"/guide/"・"/guide/index.html"）。 */
export function matchPage(url: string | undefined, base: string): PageDef | null {
  if (!url) return null;
  const path = url.split(/[?#]/)[0] ?? "";
  for (const p of PAGES) {
    const dir = joinBase(base, p.path);
    if (path === dir || path === dir.slice(0, -1) || path === `${dir}index.html`) return p;
  }
  return null;
}

/**
 * そのページの正しい住所（canonical）。新しい住所に出すビルド（base が "/"）のときだけ返す。
 * GitHub Pages 向けのビルド（base "/Underground-factory/"）では null：まだ移っていない間に、
 * 開けない住所を正しい住所として検索エンジンに伝えないように。
 */
export function canonicalUrl(base: string, path = ""): string | null {
  if (base !== "/") return null;
  return SITE_URL + path.replace(/^\/+/, "");
}

const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c]!);
}
