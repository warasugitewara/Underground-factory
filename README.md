# 地下工場クリッカー

ブラウザで遊ぶ放置・クリッカーゲーム。Vite+ / Svelte 5 / PixiJS 製。

## セットアップ

```bash
bun install
```

## コマンド

- `bunx vp dev` : 開発サーバーを起動
- `bunx vp test` : テストを実行
- `bunx vp check` : 静的チェック（lint / 型）
- `bunx vp build` : `dist/` にビルド

## デプロイ

```bash
bunx vp build
bunx wrangler deploy
```
