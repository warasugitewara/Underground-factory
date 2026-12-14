#!/usr/bin/env bash
# Cloudflare Workers の静的アセットへ公開する（設定は wrangler.jsonc）。
# サイトのルート（例 https://<GAME>.warasugi.com/）に置くので BASE_PATH は "/" でビルドする。
# 手順と前提は docs/配信/Cloudflare移行の手順.md。
#
#   scripts/deploy-cloudflare.sh            # ビルドして公開
#   scripts/deploy-cloudflare.sh --dry-run  # ビルドと確認だけ（公開しない）
#   SKIP_BUILD=1 scripts/deploy-cloudflare.sh
#
# 初回は `bunx wrangler login`（ブラウザで Cloudflare に入る）か、環境変数 CLOUDFLARE_API_TOKEN が要る。
set -euo pipefail

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; }

dry=0
case "${1:-}" in
  "") ;;
  --dry-run) dry=1 ;;
  -h | --help) usage; exit 0 ;;
  *) echo "知らない指定です: $1" >&2; usage >&2; exit 2 ;;
esac

if [ -n "${BASE_PATH:-}" ] && [ "$BASE_PATH" != "/" ]; then
  echo "Cloudflare ではサイトのルートに置くので BASE_PATH は / だけです（いま: $BASE_PATH）" >&2
  exit 2
fi

cd "$(git rev-parse --show-toplevel)"

if [ "${SKIP_BUILD:-}" != "1" ]; then
  BASE_PATH=/ bunx vp build
fi

# GitHub Pages 用（/Underground-factory/）のビルドが残っていたら止める
if ! grep -q 'src="/assets/' dist/index.html; then
  echo "dist/index.html がルート向けのビルドではありません。SKIP_BUILD を外してやり直してください" >&2
  exit 1
fi

cp deploy/cloudflare/_headers dist/_headers

if [ "$dry" = 1 ]; then
  bunx wrangler deploy --dry-run
  echo "確認だけしました（公開していません）"
else
  bunx wrangler deploy
fi
