#!/usr/bin/env bash
# 自宅の Proxmox の LXC（CT）へ公開する。GitHub Pages（scripts/deploy-pages.sh）とは別の、もう1つの置き場所。
# 手順と CT の作り方は docs/配信/Proxmox配信の手順.md。
#
# やること：
#   1. BASE_PATH（既定は /＝サイトのルート）でビルドし、dist/ を一時ディレクトリへ写す
#   2. .html/.js/.css などの .gz を作り、release.txt（どのコミットか）を足す
#   3. CT の releases/<版>/ へ rsync で送る（前の版と同じファイルはハードリンクにして容量を食わない）
#   4. current を新しい版へのリンクに一度で切り替える（途中の状態は配られない）
#   5. 古い版を KEEP 個だけ残して消す
#
#   scripts/deploy-proxmox.sh              # ビルドして送り、切り替える
#   scripts/deploy-proxmox.sh --dry-run    # ビルドと準備だけ。CT には何もしない（送る先と中身を表示）
#   scripts/deploy-proxmox.sh --list       # CT にある版と、いま配っている版を表示
#   scripts/deploy-proxmox.sh --rollback   # ひとつ前の版に戻す（ビルドしない）
#
# 設定（環境変数、または deploy/deploy.env に書く。deploy/deploy.env.example を写して使う）：
#   DEPLOY_HOST   送り先。ssh の接続先（~/.ssh/config の Host 名など、例：ugf-web）。必須
#   DEPLOY_ROOT   CT の置き場所（既定 /srv/underground-factory）
#   BASE_PATH     ビルドの置き場所（既定 /。https://example.com/sub/ に置くなら /sub/）
#   KEEP          残す版の数（既定 5、2 以上）
#   SKIP_BUILD=1  ビルドせず、いまの dist/ を送る
#   DEPLOY_LOCAL_DIR  ssh を使わず、この手元のディレクトリを CT の代わりにする（試すとき用。DEPLOY_HOST より優先）
set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

mode="deploy"
case "${1:-}" in
  "") ;;
  --dry-run) mode="dry-run" ;;
  --list) mode="list" ;;
  --rollback) mode="rollback" ;;
  -h | --help)
    sed -n '2,25p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *)
    echo "知らないオプション: $1（--dry-run / --list / --rollback）" >&2
    exit 2
    ;;
esac

if [[ -f deploy/deploy.env ]]; then
  # shellcheck disable=SC1091
  source deploy/deploy.env
fi

DEPLOY_ROOT="${DEPLOY_ROOT:-/srv/underground-factory}"
BASE_PATH="${BASE_PATH:-/}"
KEEP="${KEEP:-5}"
DEPLOY_LOCAL_DIR="${DEPLOY_LOCAL_DIR:-}"
DEPLOY_HOST="${DEPLOY_HOST:-}"

if [[ -n "$DEPLOY_LOCAL_DIR" ]]; then
  DEPLOY_ROOT="$DEPLOY_LOCAL_DIR"
  target_label="（手元）$DEPLOY_ROOT"
elif [[ -n "$DEPLOY_HOST" ]]; then
  target_label="$DEPLOY_HOST:$DEPLOY_ROOT"
elif [[ "$mode" != "dry-run" ]]; then
  echo "DEPLOY_HOST が決まっていません。deploy/deploy.env.example を deploy/deploy.env に写して書いてください。" >&2
  exit 2
else
  target_label="（未設定）:$DEPLOY_ROOT"
fi

if ! [[ "$KEEP" =~ ^[0-9]+$ ]] || ((KEEP < 2)); then
  echo "KEEP は 2 以上の数にしてください（戻せる版を残すため）: $KEEP" >&2
  exit 2
fi
case "$BASE_PATH" in
  /*/ | /) ;;
  *)
    echo "BASE_PATH は / で始まり / で終わる形にしてください（例：/ や /sub/）: $BASE_PATH" >&2
    exit 2
    ;;
esac

# shellcheck disable=SC2016 # CT 側で展開する
# CT 側で動かす小さなシェル（POSIX sh）。引数：動作 置き場所 [版の名前] [残す数]
remote_script='
set -eu
action="$1"
root="$2"
mkdir -p "$root"
cd "$root"
mkdir -p releases
cur=""
if [ -L current ]; then cur="$(basename "$(readlink current)")"; fi
case "$action" in
  list)
    for r in $(ls -1 releases | sort -r); do
      if [ "$r" = "$cur" ]; then echo "* $r（配信中）"; else echo "  $r"; fi
    done
    [ -n "$cur" ] || echo "（まだ配っている版がありません）"
    ;;
  current)
    echo "$cur"
    ;;
  activate)
    name="$3"
    keep="$4"
    [ -f "releases/$name/index.html" ] || { echo "releases/$name/index.html がありません" >&2; exit 1; }
    ln -sfn "releases/$name" .current.tmp
    mv -T .current.tmp current
    echo "配信中の版: $name"
    n=0
    for r in $(ls -1 releases | sort -r); do
      n=$((n + 1))
      if [ "$n" -gt "$keep" ] && [ "$r" != "$name" ]; then
        rm -rf "releases/$r"
        echo "古い版を消しました: $r"
      fi
    done
    ;;
  rollback)
    [ -n "$cur" ] || { echo "配っている版がないので戻せません" >&2; exit 1; }
    prev=""
    seen=""
    for r in $(ls -1 releases | sort -r); do
      if [ -n "$seen" ]; then prev="$r"; break; fi
      if [ "$r" = "$cur" ]; then seen=1; fi
    done
    [ -n "$prev" ] || { echo "$cur より前の版が残っていません" >&2; exit 1; }
    ln -sfn "releases/$prev" .current.tmp
    mv -T .current.tmp current
    echo "戻しました: $cur → $prev"
    ;;
  *)
    echo "知らない動作: $action" >&2
    exit 2
    ;;
esac
'

remote() {
  if [[ -n "$DEPLOY_LOCAL_DIR" ]]; then
    sh -c "$remote_script" sh "$@"
  else
    # シェルは標準入力で渡す。引数は置き場所・版の名前・数だけ（空白を含まない値）
    ssh "$DEPLOY_HOST" sh -s -- "$@" <<<"$remote_script"
  fi
}

case "$mode" in
  list)
    echo "送り先: $target_label"
    remote list "$DEPLOY_ROOT"
    exit 0
    ;;
  rollback)
    echo "送り先: $target_label"
    remote rollback "$DEPLOY_ROOT"
    exit 0
    ;;
esac

# ---- ビルド ----
if [[ "${SKIP_BUILD:-}" != "1" ]]; then
  BASE_PATH="$BASE_PATH" bunx vp build
fi
[[ -f dist/index.html ]] || {
  echo "dist/index.html がありません（ビルドに失敗したか、SKIP_BUILD=1 で dist が空です）" >&2
  exit 1
}
# 置き場所を取り違えたビルドを送らない（GitHub Pages 用の dist をそのまま送ってしまう事故を防ぐ）
if ! grep -q "src=\"${BASE_PATH}assets/" dist/index.html; then
  echo "dist/index.html が BASE_PATH=$BASE_PATH 用のビルドではありません。SKIP_BUILD を外してビルドし直してください。" >&2
  exit 1
fi

sha="$(git rev-parse --short HEAD)"
dirty=""
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  dirty="-dirty"
  echo "注意：コミットしていない変更があります。版の名前に -dirty を付けます。" >&2
fi
name="$(date -u +%Y%m%d-%H%M%S)-${sha}${dirty}"

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
cp -a dist/. "$stage/"

# .gz を作る（nginx の gzip_static が使う）。-n で時刻を入れず、同じ中身なら同じ .gz にする。
find "$stage" -type f \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.svg' \
  -o -name '*.json' -o -name '*.txt' -o -name '*.xml' -o -name '*.webmanifest' \) \
  -size +1k -print0 | xargs -0 -r gzip -k -9 -n

{
  echo "commit: $(git rev-parse HEAD)${dirty}"
  echo "built_at: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "base_path: $BASE_PATH"
} >"$stage/release.txt"

files="$(find "$stage" -type f | wc -l | tr -d ' ')"
size="$(du -sh "$stage" | cut -f1)"
echo "版: $name（$files ファイル、$size）"
echo "送り先: $target_label/releases/$name"

if [[ "$mode" == "dry-run" ]]; then
  echo "--dry-run なので、ここで止めます。中身："
  (cd "$stage" && find . -type f | sort | sed 's|^\./|  |')
  exit 0
fi

# ---- 送る ----
remote_cur="$(remote current "$DEPLOY_ROOT")"
link_dest=()
if [[ -n "$remote_cur" ]]; then
  link_dest=(--link-dest="$DEPLOY_ROOT/releases/$remote_cur/")
fi
if [[ -n "$DEPLOY_LOCAL_DIR" ]]; then
  dest="$DEPLOY_ROOT/releases/$name/"
else
  dest="$DEPLOY_HOST:$DEPLOY_ROOT/releases/$name/"
fi
# ディレクトリは 755・ファイルは 644 にそろえる（nginx の利用者が読めるように）
rsync -rlt --chmod=D755,F644 "${link_dest[@]}" "$stage/" "$dest"

# ---- 切り替える ----
remote activate "$DEPLOY_ROOT" "$name" "$KEEP"
echo "完了。戻すときは: scripts/deploy-proxmox.sh --rollback"
