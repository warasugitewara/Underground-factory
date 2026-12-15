#!/usr/bin/env bash
# 地下工場クリッカーを配る CT（Debian 13 の LXC を想定）の中で、root で1回だけ実行する。
# 何度実行しても同じ状態になる（2回目以降は足りないものだけ足す）。
#
#   bash setup-ct.sh <公開鍵のファイル>
#
# このスクリプトと同じ場所に nginx/ が必要（deploy/ を丸ごと CT に写してから実行する）。
# やること：
#   - nginx と rsync を入れる
#   - デプロイ専用の利用者 ugf-deploy を作り、渡された公開鍵だけでログインできるようにする（パスワードなし・sudo なし）
#   - /srv/underground-factory/releases を作り、まだ何も無ければ「準備中」のページを current にする
#   - nginx の設定を入れ、もとからある default のサイトを外し、設定を確かめてから読み直す
# sshd の設定（パスワードでのログインを止めるなど）は変えない。手順書を見て本人が決める。
set -euo pipefail

if [[ "$(id -u)" != "0" ]]; then
  echo "root で実行してください" >&2
  exit 1
fi
pubkey="${1:-}"
if [[ -z "$pubkey" || ! -f "$pubkey" ]]; then
  echo "使い方: bash setup-ct.sh <ugf-deploy に許す公開鍵のファイル>" >&2
  exit 2
fi
if ! grep -qE '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-[a-z0-9-]+|sk-[a-z0-9@.-]+) ' "$pubkey"; then
  echo "$pubkey は ssh の公開鍵に見えません（秘密鍵を渡していないか確かめてください）" >&2
  exit 2
fi

here="$(cd "$(dirname "$0")" && pwd)"
conf_dir="$here/../nginx"
[[ -f "$conf_dir/underground-factory.conf" && -f "$conf_dir/ugf-headers.conf" ]] || {
  echo "$conf_dir に nginx の設定が見つかりません。deploy/ を丸ごと写してください" >&2
  exit 1
}

USER_NAME="ugf-deploy"
ROOT="/srv/underground-factory"

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q --no-install-recommends nginx rsync openssh-server curl

# ---- デプロイ専用の利用者 ----
if ! id "$USER_NAME" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$USER_NAME"
fi
passwd -l "$USER_NAME" >/dev/null # パスワードでは入れない
home="$(getent passwd "$USER_NAME" | cut -d: -f6)"
install -d -m 700 -o "$USER_NAME" -g "$USER_NAME" "$home/.ssh"
auth="$home/.ssh/authorized_keys"
touch "$auth"
key_line="$(grep -E '^(ssh-|ecdsa-|sk-)' "$pubkey" | head -n 1)"
if ! grep -qxF "$key_line" "$auth"; then
  echo "$key_line" >>"$auth"
  echo "公開鍵を足しました"
fi
chown "$USER_NAME:$USER_NAME" "$auth"
chmod 600 "$auth"

# ---- 置き場所 ----
install -d -m 755 -o "$USER_NAME" -g "$USER_NAME" "$ROOT" "$ROOT/releases"
if [[ ! -e "$ROOT/current" ]]; then
  first="$ROOT/releases/00000000-000000-placeholder"
  install -d -m 755 -o "$USER_NAME" -g "$USER_NAME" "$first"
  cat >"$first/index.html" <<'HTML'
<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><title>地下工場クリッカー</title></head>
<body><p>準備中です。</p></body></html>
HTML
  chown "$USER_NAME:$USER_NAME" "$first/index.html"
  chmod 644 "$first/index.html"
  ln -sfn "releases/00000000-000000-placeholder" "$ROOT/current"
  chown -h "$USER_NAME:$USER_NAME" "$ROOT/current"
fi

# ---- nginx ----
install -d /etc/nginx/snippets
install -m 644 "$conf_dir/ugf-headers.conf" /etc/nginx/snippets/ugf-headers.conf
install -m 644 "$conf_dir/underground-factory.conf" /etc/nginx/sites-available/underground-factory
ln -sfn /etc/nginx/sites-available/underground-factory /etc/nginx/sites-enabled/underground-factory
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx >/dev/null 2>&1 || true
systemctl reload nginx 2>/dev/null || nginx -s reload 2>/dev/null || nginx

echo "できました。nginx は CT の中（127.0.0.1:8080）だけで待っています。確かめ方："
echo "  curl -I http://127.0.0.1:8080/          # この CT の中で"
echo "  ssh $USER_NAME@<この CT の IP> true     # 手元の PC から（デプロイ用の鍵で）"
echo "外に出すのは cloudflared を入れてから（手順書の「6」）。"
