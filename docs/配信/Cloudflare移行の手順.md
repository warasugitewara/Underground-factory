# Cloudflare への移行の手順（週末に一人で進める用）

2026-12-14 に決めた形:

- **ゲームの配信**: GitHub Pages から **Cloudflare Workers の静的アセット**へ移す（`https://dig.warasugi.com/`）。
- **自宅の Proxmox**: クラウドセーブとログインの API だけを置く（`https://dig-api.warasugi.com/`、Cloudflare Tunnel 経由）。設計は [クラウドセーブとログインの設計.md](クラウドセーブとログインの設計.md)。
- **旧サイト**（`https://warasugitewara.github.io/Underground-factory/`）: 消さずに「引っ越しました」ページにして、前のセーブを持って行けるようにする。

この手順書はゲームの移行だけを扱います。API は移行が終わってから別に進めます（ゲームの移行は API が無くても完結します）。

ゲームの URL は `https://dig.warasugi.com/`（2026-12-14 本人が決定）。API は `https://dig-api.warasugi.com/`（2026-12-15 決定、理由は設計の「1-1」）。最後の「12. 決める値」にまとめてあります。

---

## 1. なぜ Cloudflare か（比べた結果）

| | GitHub Pages（今） | Cloudflare Workers の静的アセット（移行先） |
| --- | --- | --- |
| 規約と広告 | 「オンラインビジネス・EC・商取引や商用 SaaS を主な目的とするサイトの無料ホスティングとしては使えない」とある。広告については書いていない（広告付きの無料ゲームがどちらに当たるかは、はっきりしない） | 開発者プラットフォームの規約は「コンテンツのホスティングに使える」と明記。禁止はマルウェア・広告ソフト・フィッシング・紛らわしいサブドメイン名など。商用や広告を制限する文は見当たらない |
| 無料枠 | サイト 1 GB まで、帯域は月 100 GB の目安（ソフトリミット）、ビルドは 1 時間 10 回の目安 | 静的アセットへのリクエストは無料で無制限。1 版あたり 20,000 ファイル、1 ファイル 25 MiB まで |
| ヘッダー | 自分で決める仕組みが無い | `_headers` で決められる（`/assets/*` を 1 年キャッシュにしている） |
| 独自ドメイン | 付けられる | 付けられる（warasugi.com が Cloudflare に載っていることが条件。Tunnel にも同じ条件がある） |
| 公開のしかた | `scripts/deploy-pages.sh`（gh-pages へ push） | `scripts/deploy-cloudflare.sh`（`wrangler deploy`） |
| 費用 | 0 円 | 0 円（このサイトは Worker のコードを持たない、静的アセットだけの作り） |

**Pages ではなく Workers にする理由**: Cloudflare の Pages のドキュメントの先頭に「新しい静的サイトとフルスタックのアプリは Cloudflare Workers で始める（For new static sites and full-stack applications, start with Cloudflare Workers.）」とあります。静的アセットの料金は Pages と同じ（無料）で、リポジトリには Workers 用の設定 `wrangler.jsonc` が既にあります。

**正直な注意点**（上位互換といってよいが、手間がゼロではない）:

- warasugi.com がまだ Cloudflare に載っていなければ、ネームサーバーを Cloudflare に変える作業が要ります（「3.」）。このときメール（contact@warasugi.com）の記録を落とさないことが一番大事です。
- 独自ドメインにするだけなら GitHub Pages でもできます。ログイン用の Cookie が「同じサイト」として扱われる利点も、独自ドメインにすれば GitHub Pages でも得られます。Cloudflare を選ぶ決め手は、規約がはっきりしていること・ヘッダーを決められること・Tunnel と同じ所で管理できること・公式が勧めていることです。

---

## 2. 始める前に

- [ ] Cloudflare のアカウント（無料プラン）がある
- [ ] ゲームの URL は `https://dig.warasugi.com/`（決定済み）。`dig.warasugi.com` に既に別の記録（CNAME など）が無いことを確かめた
- [ ] 手元の PC でリポジトリの `feat/v1`（またはこのブランチを取り込んだもの）が `bun install` 済みで、`bunx vp build` が通る
- [ ] warasugi.com のドメインを買った所（レジストラ）に入れる
- [ ] warasugi.com が Cloudflare に載っているか分かっている（ダッシュボードの Domains に warasugi.com が **Active** で出ていれば載っている → 「3.」は飛ばす）

---

## 3. warasugi.com を Cloudflare に載せる（まだのときだけ）

ネームサーバーの変更は反映まで最大 24 時間かかることがあります。**ゲームの移行の前日までに**済ませておくと週末が楽です。

1. Cloudflare のダッシュボード → **Domains** → **Onboard a domain** → `warasugi.com`（`www` などを付けない形）→ プランは **Free**。
2. Cloudflare が今の DNS の記録を読み込んで一覧にします。**ここで必ず見比べる**（今の DNS の管理画面と一つずつ）:
   - **MX**（メールの受け取り先。これが無いと contact@warasugi.com にメールが届かなくなる）
   - **TXT**（SPF `v=spf1 …`、DKIM、DMARC `_dmarc`、Google の確認用 `google-site-verification=…` など）
   - 今あるサイトの **A / AAAA / CNAME**（warasugi.com 本体や `www`）
   - メール関係の記録（MX、メールサービス用の CNAME）は **DNS only（灰色の雲）** のままにする。
3. Cloudflare が示す 2 つのネームサーバー名を控える。
4. レジストラで **DNSSEC を切る**（入っていれば。入れたままネームサーバーを変えるとドメインに届かなくなることがある）。
5. レジストラでネームサーバーを Cloudflare の 2 つに置き換える（名前は一字一句そのまま）。
6. Cloudflare の Domains で warasugi.com が **Active** になるのを待つ（メールでも知らせが来る）。
7. Active になったら、メールの送受信を一度ためす。
8. 必要なら Cloudflare 側で DNSSEC を入れ直す。

出典: [Change your nameservers (Full setup)](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/)

---

## 4. 手元から最初の公開をする

```bash
bunx wrangler login                      # ブラウザで Cloudflare に入る（初回だけ）
scripts/deploy-cloudflare.sh --dry-run   # ビルドと確認だけ（公開しない）
scripts/deploy-cloudflare.sh             # 公開
```

- スクリプトは `BASE_PATH=/` でビルドし、`deploy/cloudflare/_headers` を `dist/` に入れてから `wrangler deploy` します。
- 公開が終わると `https://underground-factory.<アカウント名>.workers.dev` のような URL が出ます。まずそこで開けるか見ます（広告はこの URL では出なくて構いません）。
- 2 回目からは `scripts/deploy-cloudflare.sh` だけです。GitHub Pages の `scripts/deploy-pages.sh` と同じ感覚で使えます。

この環境で確かめたこと（2026-12-14）: `--dry-run` で 22 ファイルを読み込むところまで、`wrangler dev` で次のヘッダーが付くこと。

| パス | Cache-Control | ほか |
| --- | --- | --- |
| `/`、`/guide/` など | `public, max-age=0, must-revalidate`（Cloudflare の既定。ETag で確かめてから使う） | nosniff、Referrer-Policy、Permissions-Policy、X-Frame-Options |
| `/assets/*` | `public, max-age=31536000, immutable` | 同上 |
| `/_headers` | 配信されない | |

---

## 5. 独自ドメイン（`dig.warasugi.com`）を付ける

### 5-1. 先に転送ルール「Fallback to Github」の一覧に `dig.warasugi.com` を足す（必ず Custom Domain より前）

2026-12-16（日本時間）に Cloudflare を**読み取りだけ**で確かめたこと:

- `warasugi.com` は Cloudflare で **Active**（Free）。MX の記録は 3 つある。
- ゾーンの **Rules → Redirect Rules** に有効なルール「**Fallback to Github**」がある。中身は「ホスト名が一覧に**無ければ**、`https://github.com/warasugitewara` へ **301**（クエリは捨てる）」。
- その一覧に `dig.warasugi.com` も `dig-api.warasugi.com` も**無い**。
- `dig` / `dig-api` の DNS の記録、Worker、Custom Domain はまだ無い。

このままだと、Custom Domain を付けた瞬間から `dig.warasugi.com` を開くとゲームではなく GitHub のプロフィールに飛ばされる見込みです。

効くかどうかの根拠（公式資料）: Single Redirects が Workers の Custom Domain より先に動く、と直接書いた一文は見つかりませんでした。ただ次の 2 つから、Worker より先に動くと見て準備します。

- Workers の静的アセットの資料に「Bulk Redirects は Worker の手前で動く」とある（[Redirects · Workers](https://developers.cloudflare.com/workers/static-assets/redirects/)）。
- ルールのフェーズ一覧で、Single Redirects（`http_request_dynamic_redirect`、ダッシュボードの Redirect Rules）は表の**先頭**、Bulk Redirects（`http_request_redirect`）より前で、「表の順に実行する」とある（[Phases list](https://developers.cloudflare.com/ruleset-engine/reference/phases-list/)）。

手順:

1. ダッシュボード → `warasugi.com` → **Rules** → **Redirect Rules** → 「Fallback to Github」→ **Edit**。
2. 条件（Hostname が一覧に含まれない）の値に `dig.warasugi.com` を足して **Save**。式の編集画面で開いたときは、`{ … }` の中に `"dig.warasugi.com"` を空白で区切って足す。ほかの名前は消さない。
3. **足し終えるまで `dig.warasugi.com` をブラウザで開かない**。301 はブラウザが覚えることがあり、あとで一覧に足しても GitHub に飛び続けることがある。

API（`dig-api.warasugi.com`）を Tunnel で出すときも、公開ホスト名を足す**前に**同じ一覧へ `dig-api.warasugi.com` を足す（[設計](クラウドセーブとログインの設計.md)「作る順番」の 5.）。

### 5-2. Custom Domain を付ける

1. ダッシュボード → **Workers & Pages** → `underground-factory` → **Settings** → **Domains & Routes** → **Add** → **Custom Domain**。
2. `dig.warasugi.com` を入れて確定。DNS の記録と証明書は Cloudflare が作ります。
3. 同じ名前の CNAME が既にあると付けられません。あれば先に消す（12-16 の時点では無い）。

### 5-3. 転送されていないか確かめる

```bash
curl -sI https://dig.warasugi.com/     | grep -iE '^(HTTP|location)'   # HTTP/2 200 だけ。location は出ない
curl -sI https://dig.warasugi.com/nope | grep -iE '^(HTTP|location)'   # HTTP/2 404 だけ
```

- `HTTP/2 301` と `location: https://github.com/warasugitewara` が出たら、一覧に入っていない（綴り、`Save` し忘れ）。直してからもう一度。
- `curl` では 200 なのにブラウザだけ GitHub に飛ぶときは、ブラウザが 301 を覚えている。シークレットウィンドウで開くか、そのサイトのデータを消す。

出典: [Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)、[Phases list](https://developers.cloudflare.com/ruleset-engine/reference/phases-list/)、[Redirects · Workers](https://developers.cloudflare.com/workers/static-assets/redirects/)

---

## 6. 新しい場所で確かめる

- [ ] `https://dig.warasugi.com/` でゲームが始まる（PC とスマホ）
- [ ] 遊び方・更新履歴・プライバシーポリシー・運営者情報の 4 ページが開く
- [ ] `curl -I https://dig.warasugi.com/assets/<どれか>.js` に `immutable` が付いている
- [ ] セーブの「書き出す」「読み込む」が動く（新しい場所は https なのでコピーのボタンも効く）
- [ ] 広告のスクリプトが読み込まれている（広告が実際に出るかは AdSense の審査しだい）

---

## 7. 旧サイトを「引っ越しました」ページにする

新しい場所で動くのを確かめてから。

```bash
NEW_URL=https://dig.warasugi.com/ scripts/deploy-pages-moved.sh --dry-run   # 作るだけ。出た一時フォルダの index.html を見る
NEW_URL=https://dig.warasugi.com/ scripts/deploy-pages-moved.sh             # 確認に y で公開
```

このページの動き（旧サイトの全部のパスで同じ。`404.html` にも同じものを置く）:

- **前のセーブが無い人**（初めての人、検索から来た人）: すぐ新しい場所の同じページへ送る（`/Underground-factory/guide/` → `https://dig.warasugi.com/guide/`）。
- **前のセーブがある人**: 「セーブをコピー」「ファイルに保存」「新しい場所を開く」を出す。新しい場所で「セーブを読み込む」に貼るかファイルを選べば続きから遊べる。ゲームの今の読み込み機能をそのまま使うので、ゲーム側を直さなくても動く。
- 前のセーブは消さない。何度でも持って行ける。

**旧サイトは止めない（GitHub Pages を無効にしない）**。止めると、まだ移していない人のセーブを取り出す方法が無くなります。費用はかからないので、置いたままにするのがおすすめです。

戻したいとき: `scripts/deploy-pages.sh` でゲームを GitHub Pages にもう一度出せます。

この環境で確かめたこと: 置き換えの値の確認、`--dry-run` の出力、セーブを探す処理（main が壊れていれば prev、別のアプリの値は無視）、取り出した文字列をゲームの `importText` がそのまま読めること、旧パスから新パスへの変換。**ブラウザでの見た目と動きは確かめていません**。

---

## 8. セーブの持って行き方（くわしく）

オリジン（`https://ホスト名`）が変わると、ブラウザは前のオリジンの保存領域（localStorage・IndexedDB）を見せてくれません。新しい場所から古い場所のセーブを直接読む方法もありません（Chrome 115 以降は、iframe の中の保存領域が埋め込んだ側ごとに分けられるので、旧サイトを iframe で読む手も使えない）。そこで旧サイト側で書き出して持って行ってもらいます。

| 段階 | やり方 | ゲーム側の変更 |
| --- | --- | --- |
| A（移行の日から） | 引っ越しページでコピーかファイル保存 → 新しい場所で「セーブを読み込む」 | 不要 |
| B（ゲーム側は対応済み） | 引っ越しページのボタン1つで `https://dig.warasugi.com/#ugf-import=<セーブ>` へ移る | 対応済み（`src/save/handoff.ts`、2026-12-15）。`HANDOFF=1` で出す |
| C（API ができたら） | 旧サイトで遊んでいる人にも、ログインしてクラウドに上げてもらう | API とログイン |

**段階 B の決めごと**（ゲーム側は 2026-12-15 にこのとおり実装済み。`src/save/handoff.ts`・`src/main.ts`・`src/ui/ResetDialogs.svelte`。旧サイトの `moved.js` と形式が合うことは `src/save/handoff.test.ts` で確かめている）:

- 値はセーブの文字列（localStorage の `ugf.save.main` そのもの、封筒の JSON）を UTF-8 → base64url（`=` なし）にしたもの。終盤のセーブでも 50 KB ほどなので、URL の長さは問題にならない。
- `#` の後ろはサーバーに送られない（アクセスの記録にも残らない）。
- ゲームは起動時に `#ugf-import=` を見たら、すぐ `history.replaceState` で URL から消す（ブックマークや共有に残さない）。
- 読めたら、手元に既にセーブがあれば「これまでに稼いだお金」（`earnedAllTime`）と保存時刻を並べて、どちらを使うか本人に選んでもらう。黙って上書きしない。手元に無ければそのまま読む。
- 用意できたら `HANDOFF=1 NEW_URL=… scripts/deploy-pages-moved.sh` で引っ越しページにボタンが出る。

---

## 9. AdSense と Search Console

- AdSense はサイトをドメイン単位で見ます。既存のサイトのサブドメインは別のサイトとして足せません（warasugi.com を登録していれば、`dig.warasugi.com` もその中）。出典: [AdSense ヘルプ（サイトの追加）](https://support.google.com/adsense/answer/12170421)
- `ads.txt` はルートドメイン（`https://warasugi.com/ads.txt`）に置きます。サブドメイン側に置くのは、そこが別のサイト運営者 ID を使うときだけ。出典: [AdSense ヘルプ（ads.txt とサブドメイン）](https://support.google.com/adsense/answer/9785052)
- Search Console はドメイン プロパティ（DNS の TXT で確認）にすると、サブドメインもまとめて見られます。warasugi.com が Cloudflare に載っていれば TXT を足すのは簡単です。

---

## 10. ゲーム側で直すところ

2026-12-15 に、下の 5 つ（about・privacy・README・`#ugf-import=`・404）はすべてこのブランチ（`claude/project-thread-j6zqe0`）で直しました。あわせて、ルート向けのビルド（`BASE_PATH=/`）にだけ canonical・`og:url`・`robots.txt`・`sitemap.xml` を入れています。週末の流れは [週末の移行の順番.md](週末の移行の順番.md)。

もとの一覧:

- `src/site/about.ts` の「サイトは GitHub Pages で配信しています。」→ Cloudflare に。
- プライバシーポリシー（`src/site/privacy.ts`）の配信元の説明。Cloudflare もアクセスの記録を扱う。クラウドセーブを入れるときはアカウントの情報の扱いも書き足す（[設計](クラウドセーブとログインの設計.md) の「プライバシー」）。
- README の公開のしかた（このブランチで Cloudflare の手順に書き換え済み）。
- 段階 B の `#ugf-import=`。
- ~~任意: 知らないパスにも 200 でゲームを返す設定を、404 を返す形に変えるか。~~ → 2026-12-15 本人が「404にする」と決定。`wrangler.jsonc` を `not_found_handling: "404-page"` にし、ルートに `404.html`（ゲームと案内のページへのリンク、noindex）を置いた。`wrangler dev` で、知らないパスが 404 とこのページ、`/` と `/guide/` が 200 になることを確かめた。

---

## 11. 困ったとき

| こうなった | 見るところ |
| --- | --- |
| メールが届かなくなった | Cloudflare の DNS に MX と TXT（SPF など）があるか、MX がプロキシ（オレンジの雲）になっていないか |
| ドメインにつながらない | レジストラの DNSSEC が切れているか、ネームサーバー名が合っているか、Active になっているか |
| Custom Domain が付けられない | 同じ名前の CNAME が残っていないか |
| `dig.warasugi.com` を開くと GitHub のプロフィールに飛ぶ | Redirect Rules の「Fallback to Github」の一覧に `dig.warasugi.com` があるか（5-1）。足したのにブラウザだけ飛ぶなら、ブラウザが 301 を覚えている（5-3） |
| ページは出るが絵や JS が出ない | GitHub Pages 用のビルド（`/Underground-factory/`）を送っていないか。スクリプトが止めるはずなので `SKIP_BUILD` を外してやり直す |
| ゲームを前に戻したい | `git checkout <前の版>` して `scripts/deploy-cloudflare.sh`。`bunx wrangler rollback` で一つ前の版に戻すこともできる |

---

## 12. 決める値

| 値 | 決まり | どこで使う |
| --- | --- | --- |
| ゲームのサブドメイン | `dig`（決定） | ゲームの URL、`NEW_URL`、Custom Domain |
| API のサブドメイン | `dig-api`（決定） | クラウドセーブの URL（あとで） |
| Cloudflare のアカウント | — | `wrangler login` |

---

## 出典（2026-12-14 に読んだもの）

- GitHub Pages の制限と禁止の使い方: https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
- Cloudflare Pages（新規は Workers で始める旨）: https://developers.cloudflare.com/pages/
- Workers 静的アセットの料金（無料で無制限）: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations
- Workers の制限（ファイル数・サイズ）: https://developers.cloudflare.com/workers/platform/limits/
- Workers の料金: https://developers.cloudflare.com/workers/platform/pricing/
- Pages から Workers への移行: https://developers.cloudflare.com/workers/static-assets/migrate-from-pages/
- `_headers`: https://developers.cloudflare.com/workers/static-assets/headers/
- Custom Domains: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
- ルールのフェーズ一覧（2026-12-16 に読んだ）: https://developers.cloudflare.com/ruleset-engine/reference/phases-list/
- Workers 静的アセットのリダイレクト（Bulk Redirects は Worker の手前、2026-12-16 に読んだ）: https://developers.cloudflare.com/workers/static-assets/redirects/
- 開発者プラットフォームの規約: https://www.cloudflare.com/service-specific-terms-developer-platform/
- ネームサーバーの変更: https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/
