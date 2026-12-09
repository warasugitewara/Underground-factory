#!/usr/bin/env bash
# GitHub Pages（https://warasugitewara.github.io/Underground-factory/）へ公開する。
# dist/ を作り直し、その中身だけを持つ親なしのコミットを作って gh-pages ブランチへ強制 push する。
# 作業ツリー・インデックス・いまのブランチには触れない（一時インデックスと git の配管コマンドだけを使う）。
#
#   scripts/deploy-pages.sh            # origin へ公開
#   REMOTE=upstream scripts/deploy-pages.sh
set -euo pipefail

REMOTE="${REMOTE:-origin}"
BRANCH="gh-pages"
BASE="/Underground-factory/"

cd "$(git rev-parse --show-toplevel)"

BASE_PATH="$BASE" bunx vp build
touch dist/.nojekyll # _ で始まるファイルも配信させる

index="$(mktemp -d)/index"
trap 'rm -rf "$(dirname "$index")"' EXIT

# dist/ の中身を一時インデックスに入れ、ツリーと親なしのコミットにする
GIT_INDEX_FILE="$index" git --work-tree=dist add --all --force .
tree="$(GIT_INDEX_FILE="$index" git write-tree)"
commit="$(git commit-tree "$tree" -m "deploy: $(git rev-parse --short HEAD)")"

git push --force "$REMOTE" "$commit:refs/heads/$BRANCH"
echo "published $commit to $REMOTE/$BRANCH"
