#!/usr/bin/env bash
# 旧サイト（GitHub Pages）を「引っ越しました」ページに置き換える。
# 旧サイトのセーブを読んで、コピーかファイルで新しい場所へ持って行けるようにする。セーブの無い人はそのまま新しい場所へ送る。
# gh-pages ブランチを親なしのコミットで置き換える（deploy-pages.sh と同じやり方）。作業ツリーには触れない。
# 手順と前提は docs/配信/Cloudflare移行の手順.md。新しい場所でゲームが動くのを確かめてから使う。
#
#   NEW_URL=https://<GAME>.warasugi.com/ scripts/deploy-pages-moved.sh --dry-run   # 作るだけ（公開しない）
#   NEW_URL=https://<GAME>.warasugi.com/ scripts/deploy-pages-moved.sh             # 確かめてから公開
#   HANDOFF=1  … 新しいサイトが #ugf-import= に対応してから（ボタン1つで持って行ける）
#   YES=1      … 確認を聞かない
#   戻すとき: scripts/deploy-pages.sh（ゲームをもう一度 GitHub Pages に出す）
set -euo pipefail

usage() { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; }

dry=0
case "${1:-}" in
  "") ;;
  --dry-run) dry=1 ;;
  -h | --help) usage; exit 0 ;;
  *) echo "知らない指定です: $1" >&2; usage >&2; exit 2 ;;
esac

REMOTE="${REMOTE:-origin}"
BRANCH="gh-pages"
OLD_BASE="/Underground-factory/"
NEW_URL="${NEW_URL:-}"
HANDOFF="${HANDOFF:-0}"

if ! [[ "$NEW_URL" =~ ^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?/$ ]]; then
  echo "NEW_URL に新しい場所を https://… / の形で入れてください（例 https://<GAME>.warasugi.com/）。いま: '${NEW_URL}'" >&2
  exit 2
fi
case "$HANDOFF" in 0 | 1) ;; *) echo "HANDOFF は 0 か 1 です" >&2; exit 2 ;; esac

cd "$(git rev-parse --show-toplevel)"
src="deploy/github-pages-moved"
out="$(mktemp -d)"
if [ "$dry" = 0 ]; then trap 'rm -rf "$out"' EXIT; fi

fill() {
  sed -e "s#__NEW_URL__#${NEW_URL}#g" -e "s#__HANDOFF__#${HANDOFF}#g" -e "s#__OLD_BASE__#${OLD_BASE}#g" "$1"
}
fill "$src/index.html" >"$out/index.html"
cp "$out/index.html" "$out/404.html" # 旧サイトの奥のページ（/guide/ など）もここに来る
fill "$src/moved.js" >"$out/moved.js"
touch "$out/.nojekyll"

if grep -q '__[A-Z_]*__' "$out"/*.html "$out/moved.js"; then
  echo "置き換え忘れがあります" >&2
  exit 1
fi

if [ "$dry" = 1 ]; then
  echo "作りました（公開していません）: $out"
  ls -la "$out"
  exit 0
fi

if [ "${YES:-}" != "1" ]; then
  printf '旧サイト（%s の %s）を引っ越しページに置き換えます。新しい場所: %s\nよろしいですか [y/N] ' "$REMOTE" "$BRANCH" "$NEW_URL"
  read -r answer
  case "$answer" in y | Y | yes) ;; *) echo "やめました"; exit 1 ;; esac
fi

index="$(mktemp -d)/index"
trap 'rm -rf "$out" "$(dirname "$index")"' EXIT
GIT_INDEX_FILE="$index" git --work-tree="$out" add --all --force .
tree="$(GIT_INDEX_FILE="$index" git write-tree)"
commit="$(git commit-tree "$tree" -m "moved: $NEW_URL ($(git rev-parse --short HEAD))")"
git push --force "$REMOTE" "$commit:refs/heads/$BRANCH"
echo "published $commit to $REMOTE/$BRANCH"
