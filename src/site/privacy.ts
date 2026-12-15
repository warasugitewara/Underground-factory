// プライバシーポリシー。端末に保存するものは、コードにある名前と食い違わないようテスト（site.test.ts）で確かめる。
import { CONTACT_EMAIL, OLD_SITE_URL, joinBase } from "./site";

/** ゲームがこの端末の localStorage に置くもの。コードの "ugf.…" と一致させる。 */
export const LOCAL_KEYS: readonly { key: string; what: string }[] = [
  { key: "ugf.save.main", what: "ゲームの進み具合（セーブ）" },
  { key: "ugf.save.prev", what: "ひとつ前のセーブ（読めないときの控え）" },
  { key: "ugf.save.beforeReset", what: "「はじめから」の前の工場（戻せるように残す）" },
  { key: "ugf.save.broken", what: "読み込めなかったセーブ（上書きして消さないための退避）" },
  { key: "ugf.ui.buyAmount", what: "まとめ買いの数" },
  { key: "ugf.ui.rateUnit", what: "速さの単位（/秒・/時）" },
  { key: "ugf.ui.mapNumbers", what: "マップの数値を出すかどうか" },
  { key: "ugf.ui.layerSettingsOpen", what: "層の設定を開いているかどうか" },
];

/** IndexedDB のデータベース名（自動バックアップの置き場）。 */
export const SNAPSHOT_DB = "ugf";

export const PRIVACY_ESTABLISHED = "2026-12-13";
/** 改定日。配信元を GitHub Pages から Cloudflare に移したときの書き換え（公開する日に合わせてよい）。 */
export const PRIVACY_REVISED = "2026-12-15";

export function privacyBody(base: string): string {
  const rows = LOCAL_KEYS.map(
    (k) => `<tr><td><code>${k.key}</code></td><td>${k.what}</td></tr>`,
  ).join("");
  return `
<p>地下工場クリッカー（以下「当サイト」）は、遊ぶ人の情報をできるだけ集めない作りにしています。このページでは、当サイトが端末に保存するもの、利用している外部のサービス、広告と Cookie の扱いを説明します。</p>

<h2 id="device">端末に保存する情報</h2>
<p>ゲームの進み具合と表示の好みは、お使いのブラウザの中（localStorage と IndexedDB）にだけ保存します。これらを当サイトや運営者のサーバーに送ることはありません。アカウントの登録もなく、ゲームの中で名前やメールアドレスをお聞きすることもありません。</p>
<div class="table-wrap"><table>
  <thead><tr><th scope="col">保存する場所の名前</th><th scope="col">中身</th></tr></thead>
  <tbody>${rows}<tr><td><code>${SNAPSHOT_DB}</code>（IndexedDB）</td><td>自動バックアップ（新しい順に最大10件）</td></tr></tbody>
</table></div>
<p>これらはブラウザの設定から「サイトのデータ」を消すと削除できます。消すとゲームの進み具合も消えるので、残したいときは先にゲームの「セーブを書き出す」でファイルに保存してください。書き出したファイルは、お使いの端末にだけ保存されます。</p>

<h2 id="services">利用している外部のサービス</h2>
<ul>
  <li><strong>Cloudflare</strong>（Cloudflare, Inc.）：当サイトを配信しています。ページを開くと、配信のためにアクセス元の IP アドレスなどの通信の情報を Cloudflare が扱います。扱いは <a href="https://www.cloudflare.com/ja-jp/privacypolicy/">Cloudflare のプライバシーポリシー</a>のとおりです。</li>
  <li><strong>GitHub Pages</strong>（GitHub, Inc.）：以前の住所（<code>${OLD_SITE_URL.replace("https://", "")}</code>）に、当サイトへの案内のページを置いています。そのページを開くと、アクセス元の IP アドレスなどが GitHub に記録されます。扱いは <a href="https://docs.github.com/ja/site-policy/privacy-policies/github-general-privacy-statement">GitHub の一般プライバシーステートメント</a>のとおりです。案内のページは、前の住所で遊んだセーブをこの端末の中で読み、持って来られるようにするだけで、セーブをどこかへ送ることはありません。</li>
  <li><strong>Google Fonts</strong>（Google LLC）：文字の見た目（フォント）を読み込んでいます。フォントを読み込むとき、ブラウザから Google のサーバーに接続します。</li>
</ul>
<p>当サイトは、アクセス解析のツールを使っていません。</p>

<h2 id="ads">広告と Cookie</h2>
<p>当サイトでは、第三者配信の広告サービス「Google AdSense」を利用します。</p>
<ul>
  <li>Google などの第三者配信事業者は Cookie を使って、当サイトや他のサイトへの過去のアクセス情報に基づいて広告を配信します。</li>
  <li>Google は広告 Cookie を使うことで、当サイトや他のサイトへのアクセス情報に基づいて、Google やそのパートナーが適切な広告を表示できるようにしています。</li>
  <li>パーソナライズ広告は、<a href="https://www.google.com/settings/ads">Google の広告設定</a>で無効にできます。また、<a href="https://www.aboutads.info/choices/">www.aboutads.info</a> で、パーソナライズ広告に使われる第三者配信事業者の Cookie を無効にできます。</li>
  <li>Google がこうした情報をどう使うかは、<a href="https://policies.google.com/technologies/partner-sites?hl=ja">Google のサービスを使用するサイトやアプリから収集した情報の Google による使用</a>で説明されています。</li>
</ul>
<p>お住まいの地域によっては、広告の Cookie を使う前に、同意をおたずねする画面が表示されます。Cookie はブラウザの設定で拒否することもできます。拒否しても、ゲームはそのまま遊べます。</p>

<h2 id="children">お子さまの利用について</h2>
<p>当サイトはどなたでも遊べるゲームです。ゲームを遊ぶ人から、個人を特定できる情報をお預かりすることはありません。</p>

<h2 id="mail">お問い合わせでいただいた情報</h2>
<p>メールでお問い合わせをいただいたときは、メールアドレスと書かれた内容を、お返事のためだけに使います。法令にもとづく場合をのぞき、ほかの人に渡すことはありません。</p>

<h2 id="disclaimer">免責事項</h2>
<p>当サイトのゲームと掲載している情報は、できるだけ正確になるよう努めていますが、内容を保証するものではありません。ブラウザのデータの削除や端末の不具合などでセーブが失われた場合も、運営者は責任を負いかねます。当サイトから他のサイトへ移った先の内容についても、責任を負いかねます。</p>

<h2 id="changes">このポリシーの変更</h2>
<p>法令や当サイトの内容が変わったときは、このページを改めます。大きく変わるときは、<a href="${joinBase(base, "changelog/")}">更新履歴</a>でもお知らせします。</p>

<h2 id="contact">お問い合わせ</h2>
<p>このポリシーについてのお問い合わせは、メール（<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>）でお送りください。運営者については<a href="${joinBase(base, "about/")}">運営者情報</a>をご覧ください。</p>
`;
}
