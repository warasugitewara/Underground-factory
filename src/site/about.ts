// 運営者情報。名前・連絡先は本人が決めたもの（2026-12-13）。屋号は無し（個人）。
import {
  CONTACT_EMAIL,
  OLD_SITE_URL,
  OWNER_GITHUB,
  OWNER_NAME,
  REPO_URL,
  SITE_NAME,
  SITE_URL,
  joinBase,
} from "./site";

export function aboutBody(base: string): string {
  return `
<p>${SITE_NAME}は、個人で開発しているブラウザゲームです。ゲームと、このサイトの案内のページは同じ運営者が作っています。</p>

<h2 id="operator">運営者</h2>
<dl class="facts">
  <dt>サイト名</dt><dd>${SITE_NAME}</dd>
  <dt>URL</dt><dd><a href="${SITE_URL}">${SITE_URL.replace("https://", "")}</a></dd>
  <dt>運営者</dt><dd>${OWNER_NAME}（個人）</dd>
  <dt>GitHub</dt><dd><a href="${OWNER_GITHUB}">${OWNER_GITHUB.replace("https://", "")}</a></dd>
  <dt>ソースコード</dt><dd><a href="${REPO_URL}">${REPO_URL.replace("https://", "")}</a></dd>
  <dt>お問い合わせ</dt><dd><a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a></dd>
</dl>

<h2 id="contact">お問い合わせ</h2>
<p>このサイトやゲームについてのお問い合わせは、メール（<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>）でお送りください。不具合の報告やご意見は、<a href="${REPO_URL}/issues">GitHub の Issues</a> にも書き込めます。Issues に書いた内容は公開されるので、個人情報は書かないでください。</p>

<h2 id="game">このゲームについて</h2>
<p>地面を掘り進めながら地下の工場を大きくしていく、クリッカーと放置のゲームです。Cookie Clicker のような手軽さと、工業系のゲームの「ラインを組んで眺める」楽しさを合わせることを目指しています。ゲームの進み具合はお使いのブラウザにだけ保存され、遊ぶのに登録は要りません。</p>
<p>遊び方は<a href="${joinBase(base, "guide/")}">遊び方・攻略</a>、これまでの変更は<a href="${joinBase(base, "changelog/")}">更新履歴</a>、情報の扱いは<a href="${joinBase(base, "privacy/")}">プライバシーポリシー</a>にまとめています。</p>

<h2 id="license">ライセンス</h2>
<p>ソースコードは <a href="${REPO_URL}">GitHub</a> で公開しています。ライセンスは2つに分けています。</p>
<ul>
  <li><strong>プログラム</strong>：GNU General Public License v3.0 またはそれ以降（GPL-3.0-or-later）。改変したものを配るときは、同じライセンスでソースコードも公開する決まりです。</li>
  <li><strong>絵・ゲーム名・文章</strong>（ドット絵、ゲームの中の文章、このサイトの文章、ゲーム名「${SITE_NAME}」）：<a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed">クリエイティブ・コモンズ 表示 - 非営利 - 継承 4.0 国際（CC BY-NC-SA 4.0）</a>。作者の表示が必要で、営利の目的では使えず、改変したものは同じライセンスで公開する決まりです。</li>
</ul>
<p>どのファイルがどちらに当たるかは、リポジトリの <a href="${REPO_URL}/blob/main/LICENSE-ASSETS">LICENSE-ASSETS</a> に書いています。このサイトに載せる広告は、作者が自分の作品に載せるものなので、非営利の条件には当たりません。</p>

<h2 id="thanks">謝辞</h2>
<p>建築コミュニティ「IRAQ」のみなさんに、クローズドアルファテストに協力していただいています。ありがとうございます。</p>

<h2 id="tech">使っている技術</h2>
<ul>
  <li>TypeScript、Svelte（画面の表示）、PixiJS（マップの描画）、Vite+（ビルド）</li>
  <li>ドット絵はすべてコードの中に点のデータとして描いたものです。</li>
  <li>サイトは Cloudflare（Cloudflare Workers）で配信しています。</li>
</ul>
<p>以前は <code>${OLD_SITE_URL.replace("https://", "")}</code>（GitHub Pages）で公開していました。前の住所を開くと、このサイトへの案内と、前の住所で遊んだセーブを持って来るためのページが出ます。</p>
`;
}
