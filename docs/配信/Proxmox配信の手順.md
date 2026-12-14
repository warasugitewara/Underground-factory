# 自宅の Proxmox で配信する手順（準備）

> **2026-12-14 方針が変わりました。** ゲームの配信は Cloudflare Workers の静的アセットへ移し（[Cloudflare移行の手順.md](Cloudflare移行の手順.md)）、自宅の Proxmox にはクラウドセーブとログインの API だけを置きます（[クラウドセーブとログインの設計.md](クラウドセーブとログインの設計.md)）。
> この手順書は「ゲームを自宅からも配りたくなったとき」の予備として残します。CT の作り方（「3」「4」）と Cloudflare Tunnel（「6」）は API でもそのまま使います。セーブの移し方（「8」）の最新は移行の手順書の「7」「8」です。

地下工場クリッカーを、いまの GitHub Pages に加えて（または代わりに）自宅の Proxmox の LXC（CT）から配るための手順です。
リポジトリ側の準備（設定ファイル・スクリプト・この手順書）までは済んでいます。**機器・DNS・Cloudflare にはまだ何もしていません。**
`<...>` の値は仮のものなので、決めてから埋めてください（最後に一覧があります）。

## 形（本線）

```
遊ぶ人 ──https──> Cloudflare ──Tunnel（CT から外へつなぐだけ）──> CT の cloudflared ──> CT の nginx（127.0.0.1:8080）
```

- 外への出口は Cloudflare Tunnel です。cloudflared が CT から Cloudflare へつなぎに行くだけなので、家のルーターにも OPNsense にも、外から入るポートを開けません。https も Cloudflare が受け持ちます。
- Tunnel はファイルを配る機能を持たないので、その後ろでゲームのファイルを返すサーバーが1つ要ります。nginx を選びました（比べた結果は「5」）。nginx は CT の中（127.0.0.1:8080）だけで待ち、LAN からも直接は開けません。
- CT に LAN から入る口は、ゲームを送るための ssh だけです。

## 0. 用意したもの

| ファイル | 役目 |
| --- | --- |
| `scripts/deploy-proxmox.sh` | ビルドして CT へ送り、配る版を切り替える。`--dry-run`・`--list`・`--rollback` つき |
| `deploy/deploy.env.example` | 上のスクリプトの設定の見本（`deploy/deploy.env` に写して使う。git には入らない） |
| `deploy/ct/setup-ct.sh` | CT の中で1回だけ実行する下ごしらえ（nginx・rsync・デプロイ用の利用者・置き場所） |
| `deploy/nginx/underground-factory.conf` | nginx のサイトの設定（CT の中の 127.0.0.1:8080 だけで待つ。キャッシュ・圧縮・転送・接続元の記録） |
| `deploy/nginx/ugf-headers.conf` | すべての応答に付けるセキュリティのヘッダー |
| `deploy/cloudflared/config.yml.example` | Cloudflare Tunnel を設定ファイルで管理するときの見本（本線のダッシュボードで管理する形なら不要） |

GitHub Pages の公開（`scripts/deploy-pages.sh`・`BASE_PATH=/Underground-factory/`）はそのままです。どちらのスクリプトも、自分の置き場所用にビルドし直してから送ります。

この環境で次を確かめました（Ubuntu の上で、CT の代わりに同じ手順を実行）：

- `setup-ct.sh` を2回実行しても同じ状態になる。準備中のページが配られる
- ssh 越しに送る・切り替える・古い版を消す・ひとつ前に戻す
- 2回目以降は、変わっていないファイルを前の版とハードリンクで共有する（容量をほとんど増やさない）
- 応答のヘッダー（「7」の表のとおり）、`guide` → `guide/` の転送、`.` で始まるファイルの拒否
- nginx が 127.0.0.1:8080 だけで待ち、80 番は開いていない。`CF-Connecting-IP` の接続元がログに残る
- nginx・lighttpd・Caddy の RAM（「5」の表）
- GitHub Pages 用のビルドを取り違えて送ろうとすると止まる
- 単体テスト 982 件・`vp check`・GitHub Pages 用のビルドが通る

まだ確かめていないこと：本物の Proxmox の CT（Debian 13）での実行、Cloudflare Tunnel 越しの表示、ブラウザでの見た目と遊べること。

## 1. 「移行」か「追加」か

まだ決めなくても、下の手順はどちらにも使えます。決めるときの材料です。

| | 追加（GitHub Pages も残す） | 移行（自宅に移す） |
| --- | --- | --- |
| 公開の URL | `warasugitewara.github.io/Underground-factory/` のまま＋自宅の URL | `<SUBDOMAIN>.warasugi.com` だけ |
| セーブ | 2か所で別々（下の「8. セーブ」） | 遊んでいる人に移してもらう必要がある |
| 家の回線・停電のとき | GitHub Pages は残る | 止まる（Cloudflare が覚えている分だけ一部は残る） |
| AdSense | GitHub Pages の方は審査に出しにくい（下の「9」） | 独自ドメインで審査に出せる |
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

`setup-ct.sh` がすること：nginx・rsync・curl を入れる、デプロイ専用の利用者 `ugf-deploy` を作って渡した鍵だけで入れるようにする（パスワードなし・sudo なし）、`/srv/underground-factory` を作って「準備中」のページを置く、nginx の設定を入れて読み直す。

sshd の設定は変えていません。ほかの機器と同じく鍵だけにしたい・ポートを変えたいときは、CT の `/etc/ssh/sshd_config` を本人の方針で直してください。

### 4-3. 確かめる

```bash
pct exec <CTID> -- curl -sI http://127.0.0.1:8080/          # 200 と「準備中」
ssh -i ~/.ssh/ugf-deploy ugf-deploy@192.168.1.<X> true       # 手元の PC から
```

0.x からは OPNsense で 1.x へ通さない作りなので、ssh は 1.x に届く端末（1.x 側の口を持つ PC や VPN 越し）からにしてください。

nginx は CT の外からは開けません。手元のブラウザで見たいときは ssh で穴を通します。

```bash
ssh -N -L 8080:127.0.0.1:8080 ugf-web    # 開いているあいだ、手元の http://localhost:8080/ が CT の nginx になる
```

`localhost` は https でなくても「安全な接続」として扱われるので、この形ならセーブのコピーボタンも動きます。

## 5. 配るサーバーの比較（nginx を選んだ理由）

Tunnel の後ろに置くので、https の証明書・ポートの公開・外からの攻撃への強さはサーバー側では要りません。見るのは「軽さ」「設定の短さ」「入れやすさと更新」です。

RAM はこの環境（Ubuntu 24.04、パッケージ版）で、同じ公開版の中身を配らせて測りました（PSS＝ほかと分け合う分を割った実際の使用量）。速さは 3,000 回の連続アクセスで、どれも家の上り回線で出せる量の数十倍以上だったので、比べる材料にはしていません。

| | nginx | lighttpd | Caddy | static-web-server |
| --- | --- | --- | --- | --- |
| 待機中の RAM（実測） | 2.1 MB（親＋子1つ） | 1.1 MB | 31 MB | 測っていない |
| 負荷をかけた後の RAM（実測） | 3.2 MB | 1.5 MB | 40 MB | 測っていない |
| Debian 13 のパッケージ | あり（Debian のセキュリティ更新あり） | あり | あるが 2.6.2 と古い（新しい版は Caddy の配布元から） | なし（Alpine にも見当たらない。配布元の実行ファイルを手で更新） |
| 作っておいた .gz を返す | 最初から入っている（`gzip_static`） | 確かめていない（今回はその場で圧縮して保存する設定で動かした） | 最初から入っている（`precompressed`、br・zstd も） | ある（br・zstd も） |
| 場所ごとのキャッシュとヘッダー | `location` で書く。`add_header` の引き継ぎに癖がある（共通分を別ファイルにして回避済み） | 条件の書き方が独特 | 一番短く書ける | 設定ファイルで書ける |
| https の自動化 | なし | なし | 一番の強み | あり |

選んだのは nginx です。

- RAM が一番の制約なので、Caddy の 30〜40MB は割に合いません。Caddy の一番の強みの https の自動化は、Tunnel が https を受け持つので使いません。
- lighttpd は nginx よりさらに 1MB ほど軽いですが、差は 1MB で、作っておいた .gz をそのまま返す機能と資料の多さで nginx が上です。
- static-web-server は軽くて設定も短いはずですが、Debian・Alpine のパッケージが無く、更新を手でする必要があるので外しました。
- 遊ぶ人への圧縮は Cloudflare が受け持ちます（Cloudflare は配信元に gzip・br で頼み、遊ぶ人にはブラウザとプランに合わせた方式で返す）。配信元の圧縮は Tunnel の区間の量を減らすだけなので、gzip だけで十分と判断しました。

自宅に置かない選択肢として、Cloudflare の静的ファイル配信（`wrangler.jsonc` がすでにある）もあります。家の回線や停電に左右されない代わりに、自宅のラボで動かす意味は無くなります。

## 6. Cloudflare Tunnel でつなぐ

### 6-1. CT に cloudflared を入れる（本線）

ダッシュボードで管理する形（トークンで動かす）にします。設定ファイルは要りません。

1. Cloudflare の Zero Trust の画面の Tunnels で、新しいトンネルを作る（種類は Cloudflared）。
2. 画面に出る Debian 用の入れ方の手順（パッケージの追加と `cloudflared service install <トークン>`）を、CT の中で root で実行する。トークンはリポジトリや手順書に書かない。
3. 公開するホスト名（published application）を足す：ホスト名 `<SUBDOMAIN>.warasugi.com`、行き先（service）は `http://localhost:8080`。
4. `https://<SUBDOMAIN>.warasugi.com/release.txt` が開けば、つながっています。

cloudflared は CT から Cloudflare へ外向きにつなぐだけです（Cloudflare の資料では 7844 番）。ハニーポットの画面の Tunnel が動いているので通るはずですが、OPNsense で 1.x から外への通信を絞っているなら、この CT からも通るか見てください。

ハニーポットの画面と違い、ゲームは誰でも開けるようにするので、Access（利用者の制限）はかけません。先に身内だけで試すなら、そのあいだだけかけます。

### 6-2. Cloudflare の設定で気をつけること

- 「Always Use HTTPS」は入れておく。HSTS は様子を見てから。
- Rocket Loader は切る（ページのスクリプトの読み込み方を書き換えるため、ゲームが動かなくなるおそれがある）。
- キャッシュのルールは足さなくてよい。nginx が付ける Cache-Control で足ります。新しい版を出したときのキャッシュの削除も不要です（`assets/` は名前が変わり、HTML は毎回確認するため）。
- アクセスログには、Cloudflare が付ける接続元（`CF-Connecting-IP`）が残ります（cloudflared からの接続のときだけ信じる設定にしてあります）。

### 6-3. ほかの形

- **既にあるトンネル（ハニーポットの画面のもの）に足す：** cloudflared を CT に入れずに済み、RAM も増えません。代わりに nginx の `listen` を `80` にして LAN に開き、`set_real_ip_from` をその cloudflared の IP に変え、OPNsense でその cloudflared から CT の 80 番だけを通します。ゲームとハニーポットが同じ出口を使うので、片方の作業でもう片方が止まりうる点が弱みです。設定ファイルで管理したいときは `deploy/cloudflared/config.yml.example` を使います。
- **LAN の中だけ：** nginx の `listen` を `80` にすれば `http://192.168.1.<X>/` で開けます。http なので、セーブのコピーボタンが効かない（ブラウザが https か localhost でしかクリップボードへの書き込みを許さない）、PWA が使えない、の2つの制限があります。確かめるだけなら 4-3 の ssh の穴の方が楽です。
- **ルーターのポートを開けて直接出す：** おすすめしません。家の IP が公開され、https の証明書も CT で取る必要が出ます。

## 7. 手元の PC の設定と公開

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
curl https://<SUBDOMAIN>.warasugi.com/release.txt   # 配っている版のコミットとビルドした時刻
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

## 8. セーブ（ドメインが変わると別のセーブになる）

ゲームのセーブは、ブラウザの localStorage（`ugf.save.main` など）と IndexedDB（自動のバックアップ）に入っています。どちらも「https か http か・ホスト名・ポート」の組（オリジン）ごとに分かれるので、次はすべて別のセーブです。

- `https://warasugitewara.github.io`（GitHub Pages）
- `https://<SUBDOMAIN>.warasugi.com`（Cloudflare Tunnel）
- `http://192.168.1.<X>`（LAN に開いたとき）・`http://localhost:8080`（ssh の穴で見たとき）

### いまできる移し方

前からある書き出しと読み込みを使います。

1. 前の場所で、セーブのメニューの「セーブを書き出す」を開き、文字列をコピーする。
2. 新しい場所で、「読み込む」に貼り付けて「この内容で読み込む」。

### 自動で移す方法（まだ作っていない）

- 新しいサイトの中で前のサイトを iframe で開いてセーブを読む方法は、使えません。Chrome 115 以降は iframe の中の localStorage と IndexedDB が、開いた側のサイトごとに分けられています。
- 使える方法は、前のサイトに「新しい場所へ移る」ボタンを付け、セーブを URL の `#` のあとに入れて新しいサイトを開くことです（`#` のあとはサーバーに送られません）。ゲーム側の変更なので、移行を決めたら作ります。

### github.io の注意

`warasugitewara.github.io` は、同じアカウントのほかの GitHub Pages とオリジンが同じで、localStorage を共有しています（キーに `ugf.` を付けているのでぶつかりはしません）。独自のサブドメインに移ると、ゲーム専用になります。

## 9. AdSense と独自ドメイン

- AdSense の「サイト」はドメインで登録します。`warasugitewara.github.io/Underground-factory/` のようなパスは登録できず、`ads.txt` も置けません（`ads.txt` はドメインのルートに置くため）。広告を入れるなら独自ドメインで配る方が向いています。
- AdSense の説明では、すでに登録したサイトのサブドメインを別に登録することはできません。`warasugi.com` を登録し、そのサブドメインでゲームを配る形になります。
- `ads.txt` はルートのドメイン（`https://warasugi.com/ads.txt`）に置きます。サブドメインで別の運営者 ID を使うときだけ、ルートの `ads.txt` に `subdomain=` の行を足してサブドメイン側にも置きます。同じ ID なら、ゲームの CT に置く必要はありません。いま `warasugi.com` そのもので何かを配っているかは確かめていないので、`ads.txt` を置ける場所があるか見てください。
- 審査を通したあとにドメインを変えると、新しいドメインで審査をやり直すことになるはずです（これは私の見立てで、AdSense の説明で確かめてはいません）。移行するなら、審査に出す前に決めるのがおすすめです。
- 配信の場所を変えたら、プライバシーポリシーの「GitHub Pages が配信しています」の段落（`src/site/privacy.ts`）も書き換えが要ります。下書き：

  > **自宅のサーバー**（運営者が管理）：当サイトを配信しています。ページを開くと、配信のためにアクセス元の IP アドレス・日時・開いたページ・ブラウザの種類がサーバーの記録に残ります。記録は不具合の調査と不正なアクセスへの対応にだけ使い、一定期間で消します。
  > **Cloudflare**（Cloudflare, Inc.）：当サイトへの接続を中継しています。扱いは Cloudflare のプライバシーポリシーのとおりです。

  （記録を何日で消すかは決めて書き足してください。nginx のログは Debian の既定で毎日まわし、14日分残ります）

## 10. PWA にするときの注意

- service worker は https（か localhost）でしか動きません。LAN の http では入りません。
- manifest の `start_url`・`scope` と service worker の登録先は、`BASE_PATH`（コードでは `import.meta.env.BASE_URL`）から作ってください。GitHub Pages（`/Underground-factory/`）と自宅（`/`）で違います。
- service worker もオリジンごとなので、ドメインが変わると別のアプリとしてインストールし直しになります。
- nginx の設定では HTML と `release.txt` を毎回確認にしているので、`sw.js`・`manifest.webmanifest` を置いても同じく毎回確認で配られます（`location /` に入る）。Debian の mime.types に `webmanifest` が無ければ、設定ファイルのコメントの部分を有効にします。

## 11. 困ったとき

```bash
ssh ugf-web 'ls -l /srv/underground-factory'            # current がどの版を指しているか
pct exec <CTID> -- nginx -t                             # 設定の確認
pct exec <CTID> -- tail -n 50 /var/log/nginx/underground-factory.error.log
scripts/deploy-proxmox.sh --rollback                    # ひとつ前の版に戻す
```

- `nginx: [emerg] socket() [::]:80 failed`：IPv6 を切った CT で `listen [::]:80` を有効にしたとき。その行をコメントに戻す。
- `dist/index.html が BASE_PATH=/ 用のビルドではありません`：直前に GitHub Pages 用にビルドした `dist/` を `SKIP_BUILD=1` で送ろうとしたとき。`SKIP_BUILD` を外す。
- 公開の URL が 502 などで開かない：CT で cloudflared が動いているか（`pct exec <CTID> -- systemctl status cloudflared`）、ダッシュボードの行き先が `http://localhost:8080` か、CT の中で `curl -sI http://127.0.0.1:8080/` が 200 か、を順に見る。
- 公開版が変わらない：`curl https://<SUBDOMAIN>.warasugi.com/release.txt` でコミットを確かめる。古ければブラウザの再読み込み、それでも古ければ Cloudflare のキャッシュを疑う。

## 12. 本人が決めて埋める値

| 値 | 例・メモ |
| --- | --- |
| `<SUBDOMAIN>` | 例：play・ugf・game |
| `<CTID>` | ほかの CT と重ならない番号 |
| `<STORAGE>` | テンプレートとディスクを置くストレージ |
| `<BRIDGE>`・VLAN | ほかの 1.x の CT と同じもの |
| `192.168.1.<X>` | CT の IP（AdGuard Home に名前を足すなら合わせて） |
| `<DNS の IP>` | 1.x 側の DNS |
| sshd のポートと方針 | ほかの機器に合わせる |
| Cloudflare Tunnel | 本線は CT に cloudflared を入れて新しく作る形。既存のトンネルに足すなら「6-3」 |
| 移行か追加か | 「1」を参照 |

## まだしていないこと

- 実際の機器・DNS・Cloudflare の作業（すべて本人の確認のあと）
- ゲーム側の作業：`canonical` の追加、GitHub Pages から新しい場所への案内、セーブの自動の移し方、プライバシーポリシーの書き換え、PWA
