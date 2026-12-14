# 地下工場クリッカー

地面を掘り進めながら地下に工場を広げていく、ブラウザで遊ぶクリッカー＆放置ゲームです。採掘・運搬・精錬・出荷の機械を並べてラインを組み、深い層を目指します。登録は要らず、閉じているあいだも工場は動きます。音は出ません。

**遊ぶ**：https://warasugitewara.github.io/Underground-factory/

- [遊び方・攻略](https://warasugitewara.github.io/Underground-factory/guide/)
- [更新履歴](https://warasugitewara.github.io/Underground-factory/changelog/)（日本語のざっくり版は [CHANGELOG.md](CHANGELOG.md)）
- [プライバシーポリシー](https://warasugitewara.github.io/Underground-factory/privacy/)
- [運営者情報](https://warasugitewara.github.io/Underground-factory/about/)

不具合の報告やご意見は [Issues](https://github.com/warasugitewara/Underground-factory/issues) へ。お問い合わせはメール（contact@warasugi.com）でも受け付けています。

## 遊び方（かんたん版）

くわしくはサイトの「遊び方・攻略」にまとめています。

- **掘る**：マップ左の縦穴のいちばん下（掘削面）をクリック／タップ、または **Space**。お金が入り、少しずつ深く掘り進みます。深くなると新しい層が開きます。
- **機械**：ショップの「機械」タブで買います。採掘ドリルが鉱石を掘り出し、ベルトコンベアやトロッコが運び、精錬炉が延べ棒にし、地上の出荷所がお金に変えます。いちばん遅い工程が稼ぎを決めるので、マップで赤い工程（ボトルネック）を探して足します。電力が足りないと全体が遅くなります。
- **猫**：地上の猫に餌をあげると、ごきげんな間は生産が上がり、猫ポイントがたまります。
- **鉱脈**：ときどきマップに光る場所が出ます。押すとしばらく特別な効果が付きます。
- **移転（転生）**：十分に稼いだら「転生」タブで工場を移転できます。設計図が手に入り、ずっと続く強化を買えます。2周目から「都市」タブなども出ます。
- **セーブ**：30秒ごとと、タブを閉じたり隠したりしたときに、このブラウザに自動で保存します。「セーブを書き出す」でファイルに残せ、別の端末へは「読み込む」で移せます。
- **操作**：ドラッグかホイールでマップを動かし、Ctrl＋ホイール・ピンチ・「＋／−」で拡大縮小。ショップのタブは矢印キーでも移れます。

## 技術構成

- TypeScript 7 / Vite+（`vp`）/ Bun
- マップ：PixiJS 8、HUD（ショップなどの画面）：Svelte 5
- テスト：Vitest（`vp test`）、Playwright（通しテスト）
- ドット絵はすべてコードの中の点のデータ（`src/art/sprites/`）

```
src/
  core/      ゲームの計算（状態・生産・電力・猫・鉱脈・移転・放置）。描画に依存しない
  content/   機械・層・強化・実績などの数字と、画面の文章（strings.ts）
  render/    PixiJS のマップ
  ui/        Svelte の HUD
  save/      セーブ（形式・移行・自動保存・バックアップ・書き出し）
  art/       ドット絵とその組み立て
  site/      案内のページ（遊び方・更新履歴・プライバシーポリシー・運営者情報）
docs/        設計と決めたことの記録（決定事項メモ.md など）
```

## 案内のページと更新履歴

`src/site/` の4ページは、ビルドのときに静的な HTML（`dist/guide/index.html` など）として書き出します（`src/site/plugin.ts`）。JavaScript を読まなくても中身が見えるので、検索や広告の審査でも読めます。開発サーバー（`bunx vp dev`）では `/guide/` などを開くたびに作り直します。

更新履歴のページは2つの部分からできています。

- **ざっくり版**：`CHANGELOG.md` を人が日本語で書きます。`## 2026-12-13 見出し` の下に `- 変わったこと` を並べる形で、新しいものを上に足します。
- **開発の記録（GitHub）**：ビルドした場所の git の記録（`git log`）から、遊びに関わるコミットを新しい順に60件まで載せ、GitHub のコミットへリンクします。`docs:`・`test:`・`chore:`・マージなどは載せません。公開する版より新しいものが載らないよう、ページを開いたときに GitHub へは問い合わせません。

プライバシーポリシーの「端末に保存する情報」は、コードにある `ugf.…` の名前と一致しているかをテスト（`src/site/site.test.ts`）で確かめています。保存するものを足したら、`src/site/privacy.ts` にも足してください。

## 開発

```bash
bun install
```

- `bunx vp dev` : 開発サーバーを起動
- `bunx vp test` : 単体テスト
- `bunx vp check` : 整形・lint・型チェック
- `bunx vp build` : `dist/` にビルド
- `bunx playwright test --trace off`（`bun run e2e`）: 通しテスト。本番ビルドを作って `vp preview`（ポート 4173）で動かします。初回はブラウザが必要です（`bunx playwright install chromium`）。

開発用のプレビュー画面（`art-preview.html`・`scene-preview.html`・`hud-preview.html`）は `bunx vp dev` で開けます。本番ビルドには入りません。

サイトのルート以外（`https://example.com/sub/` など）に置くときは、置き場所をビルド時に渡します。

```bash
BASE_PATH=/sub/ bunx vp build
```

## 公開（GitHub Pages）

https://warasugitewara.github.io/Underground-factory/ で公開しています。中身は `gh-pages` ブランチ（`dist/` の中身と `.nojekyll` だけ）です。

更新するときは、次のスクリプトを実行します。`BASE_PATH=/Underground-factory/` でビルドし、`dist/` だけを持つ親なしのコミットを作って `gh-pages` へ強制 push します（作業ツリーやいまのブランチには触れません）。

```bash
scripts/deploy-pages.sh
```

手で行う場合は次のとおりです。

```bash
BASE_PATH=/Underground-factory/ bunx vp build
touch dist/.nojekyll
export GIT_INDEX_FILE="$(mktemp -d)/index"
git --work-tree=dist add --all --force .
tree="$(git write-tree)"
unset GIT_INDEX_FILE
commit="$(git commit-tree "$tree" -m "deploy: $(git rev-parse --short HEAD)")"
git push --force origin "$commit:refs/heads/gh-pages"
```

## 公開（Cloudflare Workers の静的アセット）

設定は `wrangler.jsonc`（`dist/` をそのまま配信）。サイトのルートに置くので `BASE_PATH` は付けずにビルドします。Cloudflare へのログイン（`bunx wrangler login`）か、環境変数 `CLOUDFLARE_API_TOKEN` が必要です。

```bash
bunx vp build
bunx wrangler deploy
```

## 公開（自宅の Proxmox・準備中）

自宅の Proxmox の LXC（CT）から配るための設定とスクリプトがあります（まだ使っていません）。外への出口は Cloudflare Tunnel、CT の中では nginx が 127.0.0.1:8080 だけで待ちます（ポートは開けません）。サイトのルートに置くので `BASE_PATH=/` でビルドし、版ごとのディレクトリに送ってから一度で切り替えます。CT の作り方・Cloudflare Tunnel・セーブの移し方・AdSense の注意は [docs/配信/Proxmox配信の手順.md](docs/配信/Proxmox配信の手順.md) にあります。

```bash
cp deploy/deploy.env.example deploy/deploy.env   # 送り先（ssh の Host 名）を書く
scripts/deploy-proxmox.sh --dry-run
scripts/deploy-proxmox.sh
scripts/deploy-proxmox.sh --rollback
```

## ライセンス

2つのライセンスを組み合わせています。Copyright (c) 2026 warasugi

- **プログラム（コード）**：[GPL-3.0-or-later](LICENSE)
- **絵・ゲーム名・文章**（`src/art/sprites/`・`src/art/palette.ts` のドット絵、`src/content/strings.ts` などの文章、`CHANGELOG.md`・`docs/`、ゲーム名「地下工場クリッカー」）：[CC BY-NC-SA 4.0](LICENSE-ASSETS)

どのファイルがどちらに当たるかと、できること・できないことの要約は [LICENSE-ASSETS](LICENSE-ASSETS) にあります。フォークしたゲームを公開するときは、絵・文章・ゲーム名を差し替えるか、CC BY-NC-SA 4.0 の条件（作者の表示・非営利・同じライセンス）を守ってください。
