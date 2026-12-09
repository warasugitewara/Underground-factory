# 地下工場クリッカー

ブラウザで遊ぶ放置・クリッカーゲーム。地下へ掘り進めながら、採掘・運搬・精錬・出荷の機械を並べて工場を大きくしていきます。Vite+ / Svelte 5 / PixiJS 製。音は出ません。

## 遊び方

- **掘る**：マップ左の「最前線」（掘削面）をクリック／タップするとお金が入り、少しずつ深く掘り進みます。深くなると新しい層が開きます。
- **マップの移動**：ドラッグで動かします。ホイールで上下に移動、Ctrl＋ホイール・ピンチ・「＋／−」で拡大縮小。ミニマップを押すとその深さへ、矢印のボタンで「採掘場へ移動」します。
- **機械**：ショップの「機械」タブで買います。採掘ドリルが鉱石を掘り出し、ベルトコンベアやトロッコが運び、精錬炉が延べ棒にし、地上の出荷所がお金に変えます。最前線の掘削機は自動で掘り進めます。電力が足りないと全体が遅くなるので発電機も。「いまのボトルネック」に足りない工程が出ます。
- **効果**：「効果」タブのアップグレードで、機械やクリックがまとめて強くなります。いま効いている効果は左上のチップに並びます。
- **猫**：地上の猫に餌をあげると、ごきげんな間は生産が上がり、猫ポイントがたまります。猫ポイントは「猫」タブで強化や機械のレベル上げに使えます。
- **転生**：十分に稼いだら「転生」タブで工場を移転できます。進み具合はリセットされますが、設計図が手に入り、ずっと続く強化を買えます。
- **フィーバー**：ときどきマップに光る場所が出ます。押すとしばらく特別な効果が付きます。
- **セーブ**：30秒ごとと、タブを閉じたり隠したりしたときに自動でこのブラウザに保存します。閉じている間もある程度は稼いでいて、戻ると「おかえり」が出ます。
- **セーブの書き出し／読み込み**：ショップ上部の「セーブを書き出す」で、ファイル（.json）に保存するか、文字列をコピーできます。別のブラウザや端末では「読み込む」でファイルを選ぶか文字列を貼り付けます（いまの進み具合は上書きされます）。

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
