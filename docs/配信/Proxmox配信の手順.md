# 自宅の Proxmox で配信する手順（準備）

地下工場クリッカーを、いまの GitHub Pages に加えて（または代わりに）自宅の Proxmox の LXC（CT）から配るための手順です。
リポジトリ側の準備（設定ファイル・スクリプト・この手順書）までは済んでいます。**機器・DNS・Cloudflare にはまだ何もしていません。**
`<...>` の値は仮のものなので、決めてから埋めてください（最後に一覧があります）。

## 0. 用意したもの

| ファイル | 役目 |
| --- | --- |
| `scripts/deploy-proxmox.sh` | ビルドして CT へ送り、配る版を切り替える。`--dry-run`・`--list`・`--rollback` つき |
| `deploy/deploy.env.example` | 上のスクリプトの設定の見本（`deploy/deploy.env` に写して使う。git には入らない） |
| `deploy/ct/setup-ct.sh` | CT の中で1回だけ実行する下ごしらえ（nginx・rsync・デプロイ用の利用者・置き場所） |
| `deploy/nginx/underground-factory.conf` | nginx のサイトの設定（キャッシュ・圧縮・転送） |
| `deploy/nginx/ugf-headers.conf` | すべての応答に付けるセキュリティのヘッダー |
| `deploy/cloudflared/config.yml.example` | Cloudflare Tunnel を設定ファイルで管理するときの見本（ダッシュボードで管理するなら不要） |

GitHub Pages の公開（`scripts/deploy-pages.sh`・`BASE_PATH=/Underground-factory/`）はそのままです。どちらのスクリプトも、自分の置き場所用にビルドし直してから送ります。

この環境で次を確かめました（Ubuntu の上で、CT の代わりに同じ手順を実行）：

- `setup-ct.sh` を2回実行しても同じ状態になる。準備中のページが配られる
- ssh 越しに送る・切り替える・古い版を消す・ひとつ前に戻す
- 2回目以降は、変わっていないファイルを前の版とハードリンクで共有する（容量をほとんど増やさない）
- 応答のヘッダー（下の表のとおり）、`guide` → `guide/` の転送、`.` で始まるファイルの拒否
- GitHub Pages 用のビルドを取り違えて送ろうとすると止まる
- 単体テスト 982 件・`vp check`・GitHub Pages 用のビルドが通る

まだ確かめていないこと：本物の Proxmox の CT（Debian 13）での実行、Cloudflare Tunnel 越しの表示、ブラウザでの見た目と遊べること。

## 1. 「移行」か「追加」か

まだ決めなくても、下の手順はどちらにも使えます。決めるときの材料です。

| | 追加（GitHub Pages も残す） | 移行（自宅に移す） |
| --- | --- | --- |
| 公開の URL | `warasugitewara.github.io/Underground-factory/` のまま＋自宅の URL | `<SUBDOMAIN>.warasugi.com` だけ |
| セーブ | 2か所で別々（下の「6. セーブ」） | 遊んでいる人に移してもらう必要がある |
| 家の回線・停電のとき | GitHub Pages は残る | 止まる（Cloudflare が覚えている分だけ一部は残る） |
| AdSense | GitHub Pages の方は審査に出しにくい（下の「7」） | 独自ドメインで審査に出せる |
| 向いている使い方 | 試遊版・LAN での確認・身内向けの先行公開 | 広告を入れて本番にする |

同じ内容を2か所で公開し続けると、検索では同じページが2つある扱いになります。両方を公開するなら、どちらが本物かをページに書く（`<link rel="canonical">`）作業がゲーム側に要ります（まだしていません）。

## 2. 置き場所（BASE_PATH）

ビルドは「サイトのどこに置くか」で中身が変わります。仕組みは前からあり（`vite.config.ts` の `BASE_PATH`）、今回は変えていません。

- GitHub Pages：`/Underground-factory/`（`scripts/deploy-pages.sh` が付ける）
- 自宅：`/`（`scripts/deploy-proxmox.sh` の既定。`https://<SUBDOMAIN>.warasugi.com/` のルートで配る）

パスの下（`https://example.com/ugf/` など）に置くときは `BASE_PATH=/ugf/` にし、nginx の設定も `location /ugf/` に書き換えます。サブドメインのルートの方が簡単なので、そちらを前提にしています。

## 3. CT を作る（Proxmox のノードで、本人が実行）

軽い静的サイトなので小さくて足ります。RAM が一番の制約なので 256MB にしています（nginx は数 MB しか使いません）。再起動に強いので、UPS の外のノードでも困りません。

```bash
# テンプレートの名前を確かめる（版の数字は時期で変わる）
pveam update
pveam available --section system | grep debian-13
pveam download <STORAGE> debian-13-standard_<版>_amd64.tar.zst

pct create <CTID> <STORAGE>:vztmpl/debian-13-standard_<版>_amd64.tar.zst \
  --hostname ugf-web \
  --unprivileged 1 --features nesting=1 \
  --cores 1 --memory 256 --swap 256 \
  --rootfs <STORAGE>:4 \
  --net0 name=eth0,bridge=<BRIDGE>,ip=192.168.1.<X>/24,gw=192.168.1.1 \
  --nameserver <DNS の IP> \
  --onboot 1 --start 1
```

- 1.x（VM のサービス側）に置く前提です。`<BRIDGE>` と VLAN は、ほかの 1.x の CT と同じにしてください。
- `nesting=1` は、新しい systemd が非特権 CT で求めることがあるため付けています。
- 公開版の中身は毎回 1.4MB 程度で、5版残しても数 MB です。ディスクは 4GB で余ります。

## 4. CT の中を整える

### 4-1. デプロイ用の鍵を作る（手元の PC）

```bash
ssh-keygen -t ed25519 -f ~/.ssh/ugf-deploy -C ugf-deploy
```

### 4-2. 下ごしらえのスクリプトを CT に入れて実行する

```bash
# 手元の PC（リポジトリの中）で
tar czf /tmp/ugf-deploy.tgz deploy/ct deploy/nginx
scp /tmp/ugf-deploy.tgz ~/.ssh/ugf-deploy.pub root@<PVE ノード>:/root/

# Proxmox のノードで
pct push <CTID> /root/ugf-deploy.tgz /root/ugf-deploy.tgz
pct push <CTID> /root/ugf-deploy.pub /root/ugf-deploy.pub
pct exec <CTID> -- bash -c 'cd /root && tar xzf ugf-deploy.tgz && bash deploy/ct/setup-ct.sh /root/ugf-deploy.pub'
```

`setup-ct.sh` がすること：nginx・rsync を入れる、デプロイ専用の利用者 `ugf-deploy` を作って渡した鍵だけで入れるようにする（パスワードなし・sudo なし）、`/srv/underground-factory` を作って「準備中」のページを置く、nginx の設定を入れて読み直す。

sshd の設定は変えていません。ほかの機器と同じく鍵だけにしたい・ポートを変えたいときは、CT の `/etc/ssh/sshd_config` を本人の方針で直してください。

### 4-3. 確かめる

```bash
curl -I http://192.168.1.<X>/                 # 200 と「準備中」
ssh -i ~/.ssh/ugf-deploy ugf-deploy@192.168.1.<X> true
```

0.x からは OPNsense で 1.x へ通さない作りなので、1.x に届く端末（1.x 側の口を持つ PC や VPN 越し）から確かめてください。

## 5. 手元の PC の設定と公開

`scripts/deploy-proxmox.sh` は bash・git・bun・rsync・ssh を使います（`deploy-pages.sh` と同じ場所で動かせば、足りないのは rsync くらいです。Windows なら WSL の中が楽です）。

`~/.ssh/config` に書く：

```
Host ugf-web
  HostName 192.168.1.<X>
  User ugf-deploy
  IdentityFile ~/.ssh/ugf-deploy
  # Port <sshd のポートを変えたなら>
```

設定を写す：

```bash
cp deploy/deploy.env.example deploy/deploy.env   # DEPLOY_HOST=ugf-web のままでよければ書き換え不要
```

公開する：

```bash
scripts/deploy-proxmox.sh --dry-run   # ビルドと準備だけ。送る中身を表示して止まる
scripts/deploy-proxmox.sh             # 送って切り替える
scripts/deploy-proxmox.sh --list      # CT にある版（* が配信中）
scripts/deploy-proxmox.sh --rollback  # ひとつ前の版に戻す
curl http://192.168.1.<X>/release.txt # 配っている版のコミットとビルドした時刻
```

- 版は `releases/<日時>-<コミット>/` に置き、`current` のリンクを一度で付け替えます。送っている途中の半端な状態は配られません。
- コミットしていない変更があると、版の名前に `-dirty` が付きます。
- 古い版は `KEEP`（既定 5）個だけ残します。

### 配るときのヘッダー

| どれ | Cache-Control | 理由 |
| --- | --- | --- |
| `assets/`（名前にハッシュつき） | 1年・変わらない（immutable） | 中身が変わると名前も変わる |
| `index.html`・`guide/` などの案内・`release.txt` | 毎回確認（no-cache） | 新しい版がすぐ届くように。変わっていなければ 304 で軽い |
| `ads.txt`（置いたとき） | 1日 | |

全部に `X-Content-Type-Options`・`Referrer-Policy`・`Permissions-Policy`・`X-Frame-Options: SAMEORIGIN` を付けます。CSP は報告だけの見本を `ugf-headers.conf` にコメントで置いています（AdSense を入れると読み込み先が大きく増えるため、強制はしない方針）。

`.html`・`.js`・`.css` などは送る前に `.gz` を作り、nginx はそれをそのまま返します（`gzip_static`）。

### nginx を選んだ理由

静的なファイルを配るだけなので、軽さを一番にしました。nginx は Debian の標準のパッケージで、待機中の RAM が数 MB と小さく、作っておいた `.gz` を返す機能（`gzip_static`）が最初から入っています。Caddy は設定が短く https の証明書を自動で取れるのが強みですが、Cloudflare Tunnel を使えば https は Cloudflare が受け持ち、LAN だけなら証明書は要らないので、その強みが活きません。

## 6. 外に出すか、出さないか

### A. LAN の中だけ

`http://192.168.1.<X>/` で遊べます。試遊や見た目の確認向けです。http なので次の制限があります。

- セーブを書き出す画面の「コピー」ボタンが効きません（ブラウザが https でしかクリップボードへの書き込みを許さないため）。文字列を手で選んでコピーしてください。
- PWA（ホーム画面に入れる・オフラインで動く）は使えません。

### B. Cloudflare Tunnel で公開する（おすすめ）

家のポートを新しく開けずに公開でき、https も Cloudflare が受け持ちます。ハニーポットの画面と同じやり方です。

1. Cloudflare の Zero Trust の画面の Tunnels で、既にあるトンネルに公開するホスト名を足すか、新しいトンネルを作る。
2. ホスト名 `<SUBDOMAIN>.warasugi.com`、行き先（service）を `http://192.168.1.<X>:80` にする。
3. cloudflared が動いている CT・VM から、この CT の 80 番に届くか確かめる（OPNsense の規則）。
4. ハニーポットの画面と違い、ゲームは誰でも開けるようにするので、Access（利用者の制限）はかけない。先に身内だけで試すなら、そのあいだだけかける。

ダッシュボードで管理する形（トークンで動かす）なら設定ファイルは要りません。設定ファイルで管理したいときは `deploy/cloudflared/config.yml.example` を使います。

Cloudflare の設定で気をつけること：

- 「Always Use HTTPS」は入れておく。HSTS は様子を見てから。
- Rocket Loader は切る（ページのスクリプトの読み込み方を書き換えるため、ゲームが動かなくなるおそれがある）。
- キャッシュのルールは足さなくてよい。nginx が付ける Cache-Control で足ります。新しい版を出したときのキャッシュの削除も不要です（`assets/` は名前が変わり、HTML は毎回確認するため）。
- アクセスログに本当の接続元を残したいときは、`underground-factory.conf` の `set_real_ip_from` の行を、cloudflared のいる IP に合わせて有効にします。

### C. ルーターのポートを開けて直接出す

おすすめしません。家の IP が公開され、https の証明書も CT で取る必要が出ます。

## 7. セーブ（ドメインが変わると別のセーブになる）

ゲームのセーブは、ブラウザの localStorage（`ugf.save.main` など）と IndexedDB（自動のバックアップ）に入っています。どちらも「https か http か・ホスト名・ポート」の組（オリジン）ごとに分かれるので、次はすべて別のセーブです。

- `https://warasugitewara.github.io`（GitHub Pages）
- `https://<SUBDOMAIN>.warasugi.com`（Cloudflare Tunnel）
- `http://192.168.1.<X>`（LAN）

### いまできる移し方

前からある書き出しと読み込みを使います。

1. 前の場所で、セーブのメニューの「セーブを書き出す」を開き、文字列をコピーする。
2. 新しい場所で、「読み込む」に貼り付けて「この内容で読み込む」。

### 自動で移す方法（まだ作っていない）

- 新しいサイトの中で前のサイトを iframe で開いてセーブを読む方法は、使えません。Chrome 115 以降は iframe の中の localStorage と IndexedDB が、開いた側のサイトごとに分けられています。
- 使える方法は、前のサイトに「新しい場所へ移る」ボタンを付け、セーブを URL の `#` のあとに入れて新しいサイトを開くことです（`#` のあとはサーバーに送られません）。ゲーム側の変更なので、移行を決めたら作ります。

### github.io の注意

`warasugitewara.github.io` は、同じアカウントのほかの GitHub Pages とオリジンが同じで、localStorage を共有しています（キーに `ugf.` を付けているのでぶつかりはしません）。独自のサブドメインに移ると、ゲーム専用になります。

## 8. AdSense と独自ドメイン

- AdSense の「サイト」はドメインで登録します。`warasugitewara.github.io/Underground-factory/` のようなパスは登録できず、`ads.txt` も置けません（`ads.txt` はドメインのルートに置くため）。広告を入れるなら独自ドメインで配る方が向いています。
- AdSense の説明では、すでに登録したサイトのサブドメインを別に登録することはできません。`warasugi.com` を登録し、そのサブドメインでゲームを配る形になります。
- `ads.txt` はルートのドメイン（`https://warasugi.com/ads.txt`）に置きます。サブドメインで別の運営者 ID を使うときだけ、ルートの `ads.txt` に `subdomain=` の行を足してサブドメイン側にも置きます。同じ ID なら、ゲームの CT に置く必要はありません。いま `warasugi.com` そのもので何かを配っているかは確かめていないので、`ads.txt` を置ける場所があるか見てください。
- 審査を通したあとにドメインを変えると、新しいドメインで審査をやり直すことになるはずです（これは私の見立てで、AdSense の説明で確かめてはいません）。移行するなら、審査に出す前に決めるのがおすすめです。
- 配信の場所を変えたら、プライバシーポリシーの「GitHub Pages が配信しています」の段落（`src/site/privacy.ts`）も書き換えが要ります。下書き：

  > **自宅のサーバー**（運営者が管理）：当サイトを配信しています。ページを開くと、配信のためにアクセス元の IP アドレス・日時・開いたページ・ブラウザの種類がサーバーの記録に残ります。記録は不具合の調査と不正なアクセスへの対応にだけ使い、一定期間で消します。
  > **Cloudflare**（Cloudflare, Inc.）：当サイトへの接続を中継しています。扱いは Cloudflare のプライバシーポリシーのとおりです。

  （記録を何日で消すかは決めて書き足してください。nginx のログは Debian の既定で毎日まわし、14日分残ります）

## 9. PWA にするときの注意

- service worker は https（か localhost）でしか動きません。LAN の http では入りません。
- manifest の `start_url`・`scope` と service worker の登録先は、`BASE_PATH`（コードでは `import.meta.env.BASE_URL`）から作ってください。GitHub Pages（`/Underground-factory/`）と自宅（`/`）で違います。
- service worker もオリジンごとなので、ドメインが変わると別のアプリとしてインストールし直しになります。
- nginx の設定では HTML と `release.txt` を毎回確認にしているので、`sw.js`・`manifest.webmanifest` を置いても同じく毎回確認で配られます（`location /` に入る）。Debian の mime.types に `webmanifest` が無ければ、設定ファイルのコメントの部分を有効にします。

## 10. 困ったとき

```bash
ssh ugf-web 'ls -l /srv/underground-factory'            # current がどの版を指しているか
pct exec <CTID> -- nginx -t                             # 設定の確認
pct exec <CTID> -- tail -n 50 /var/log/nginx/underground-factory.error.log
scripts/deploy-proxmox.sh --rollback                    # ひとつ前の版に戻す
```

- `nginx: [emerg] socket() [::]:80 failed`：IPv6 を切った CT で `listen [::]:80` を有効にしたとき。その行をコメントに戻す。
- `dist/index.html が BASE_PATH=/ 用のビルドではありません`：直前に GitHub Pages 用にビルドした `dist/` を `SKIP_BUILD=1` で送ろうとしたとき。`SKIP_BUILD` を外す。
- 公開版が変わらない：`curl https://<SUBDOMAIN>.warasugi.com/release.txt` でコミットを確かめる。古ければブラウザの再読み込み、それでも古ければ Cloudflare のキャッシュを疑う。

## 11. 本人が決めて埋める値

| 値 | 例・メモ |
| --- | --- |
| `<SUBDOMAIN>` | 例：play・ugf・game |
| `<CTID>` | ほかの CT と重ならない番号 |
| `<STORAGE>` | テンプレートとディスクを置くストレージ |
| `<BRIDGE>`・VLAN | ほかの 1.x の CT と同じもの |
| `192.168.1.<X>` | CT の IP（AdGuard Home に名前を足すなら合わせて） |
| `<DNS の IP>` | 1.x 側の DNS |
| sshd のポートと方針 | ほかの機器に合わせる |
| Cloudflare Tunnel | 既存のトンネルに足すか、新しく作るか |
| 移行か追加か | 「1」を参照 |

## まだしていないこと

- 実際の機器・DNS・Cloudflare の作業（すべて本人の確認のあと）
- ゲーム側の作業：`canonical` の追加、GitHub Pages から新しい場所への案内、セーブの自動の移し方、プライバシーポリシーの書き換え、PWA
