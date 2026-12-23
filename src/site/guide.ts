// 遊び方・攻略のページ。層・機械・数字はゲームの中身（src/content）から読むので、調整してもずれない。
import { toHex } from "../art/color";
import { BALANCE } from "../content/balance";
import { layers } from "../content/layers";
import { machines } from "../content/machines";
import { ja } from "../content/strings";
import { escapeHtml } from "./site";

const name = (key: string): string => ja[key] ?? key;
const fmtDepth = (m: number): string => `${m.toLocaleString("ja-JP")}m`;

/** その層に着くと買えるようになる機械（深さだけで解放されるもの。移転後の研究で出るものは除く）。 */
export function machinesUnlockedAt(depth: number): string[] {
  return machines
    .filter((m) => m.unlock.depth === depth && !m.unlock.blueprintUpgrade && !m.unlock.relocations)
    .map((m) => name(m.nameKey));
}

function layerList(): string {
  return `<ol class="layers">${layers
    .map((l) => {
      const range = Number.isFinite(l.endDepth)
        ? `${fmtDepth(l.startDepth)}〜${fmtDepth(l.endDepth)}`
        : `${fmtDepth(l.startDepth)}〜`;
      const added = machinesUnlockedAt(l.startDepth);
      return `<li><span class="swatch" style="background:${toHex(l.color)}" aria-hidden="true"></span><strong>${escapeHtml(name(l.nameKey))}</strong><span class="depth">${range}</span><span class="what">${
        added.length > 0 ? `新しい機械：${added.map(escapeHtml).join("・")}` : "はじめの層"
      }</span></li>`;
    })
    .join("")}</ol>`;
}

export function guideBody(): string {
  const feedHours = Math.round(100 / BALANCE.catMoodDecayPerHour);
  const feedCooldownMin = BALANCE.catFeedCooldownMs / 60_000;
  const feverMin = BALANCE.feverIntervalMs.map((ms) => ms / 60_000);
  const second = layers[1]!;
  return `
<p>地下工場クリッカーは、地面を掘り進めながら地下に工場を広げていくクリッカー＆放置ゲームです。はじめは手で岩を掘り、機械を買い足すほど工場が自動で動くようになります。ブラウザだけで遊べ、閉じているあいだも工場は動き続けます。</p>

<h2 id="first">はじめの数分</h2>
<p>ゲームを始めると、左上に「次にやること」が1行ずつ出ます。やったことは自動で飛ばされ、×で隠すこともできます。流れは次のとおりです。</p>
<ol>
  <li>マップの左にある縦穴のいちばん下（掘っている最前線）の<strong>掘削面</strong>（岩の壁）をクリック、スマホならタップして掘ります。1回ごとに少しお金が入り、少し深くなります。</li>
  <li>ショップ（パソコンでは右、スマホでは下）で<strong>${name("machine.drill.name")}</strong>を買います。鉱石を自動で掘り出します。</li>
  <li><strong>${name("machine.belt.name")}</strong>を買って、掘った鉱石を運べるようにします。</li>
  <li><strong>${name("machine.ship-depot.name")}</strong>を買うと、鉱石がお金に変わり始めます。</li>
  <li>地上の猫に<strong>餌</strong>をあげます。機嫌が良いあいだは工場全体の生産が上がります。</li>
  <li><strong>${name("machine.digger.name")}</strong>を買うと、手で掘らなくても深さが進みます。</li>
  <li>深さ${fmtDepth(second.startDepth)}の<strong>${name(second.nameKey)}</strong>まで掘り進めます。</li>
  <li><strong>${name("machine.smelter.name")}</strong>を買って鉱石をインゴットにすると、高く売れます。</li>
</ol>
<p>ここまでで工場の基本がそろいます。あとは稼いだお金で機械を増やし、より深い層を目指します。</p>

<h2 id="line">工場のしくみ</h2>
<p>鉱石は<strong>採掘 → 運搬 → 精錬 → 出荷</strong>の順に流れ、出荷したぶんがお金になります。工場の稼ぎは、いちばん遅い工程で決まります。ドリルばかり増やしても、ベルトや出荷所が追いつかなければ稼ぎは増えません。</p>
<ul>
  <li>ショップの機械の行には「買うと +◯/秒」と、買ったときに増える稼ぎが出ます。増えないときは、いまのボトルネックなどの理由が書かれます。</li>
  <li>マップの工程ごとに、いまの量と使われ具合のバーが出ます。赤くなっている工程がボトルネックです。</li>
  <li>機械にカーソルを合わせる（スマホはタップ）と、何をする機械か、いま実際にどれだけ動いているかが分かります。</li>
  <li>${name("machine.smelter.name")}などの機械は<strong>電力</strong>を使います。発電機が足りないと工場全体がゆっくりになります（止まりはしません）。</li>
</ul>

<h2 id="layers">地層</h2>
<p>深く掘るほど新しい層に着き、鉱石が高く売れるようになり、新しい機械が買えるようになります。そのかわり、深い層に置く機械ほど値段が上がります。</p>
${layerList()}
<p>${name("machine.gen-hydro.name")}は${name("layer.lake.name")}、${name("machine.gen-geo.name")}は${name("layer.magma.name")}、${name("machine.ancient-machine.name")}は${name("layer.ruins.name")}にだけ置ける、その層ならではの機械です。</p>

<h2 id="cat">猫の世話</h2>
<p>地上には猫がいます。餌をあげると機嫌が上がり、機嫌が良いあいだは生産が +${Math.round(BALANCE.catBonusPct * 100)}% になります。機嫌はおよそ${feedHours}時間でなくなり、餌は${feedCooldownMin}分に1回あげられます。</p>
<p>餌をあげると<strong>猫ポイント</strong>もたまり、猫の強化や機械のレベル上げに使えます。世話をしなくても罰はなく、ボーナスがなくなるだけです。機嫌が良いあいだは、猫がときどきお金を見つけて持ってきます。</p>

<h2 id="fever">鉱脈とフィーバー</h2>
<p>マップの掘った場所に、ときどき光る<strong>鉱脈</strong>が出ます（およそ${feverMin[0]}〜${feverMin[1]}分に1回、${BALANCE.feverSpotLifetimeMs / 1000}秒で消えます）。クリックすると、しばらく生産が上がるフィーバーなどが起こります。</p>
<ul>
  <li>同じ工程の機械が${BALANCE.specialMinMachines}台以上あると、その台数に応じて工場全体が強くなる「工程スペシャル」が出ることがあります。</li>
  <li>違う種類の効果が重なると「フィーバーコンボ」になり、倍率がかけ算になります。</li>
</ul>

<h2 id="relocate">移転と設計図</h2>
<p>工場が大きくなって伸びが鈍ってきたら、「転生」タブから<strong>新しい鉱山へ移転</strong>できます。工場はいちからになりますが、それまでの稼ぎに応じて<strong>設計図</strong>がもらえ、ずっと残る強化に使えます。猫まわりと実績は移転しても残ります。</p>
<p>移転を重ねると、鉱石処理の研究や「都市」タブなど、2周目からの遊びが増えていきます。</p>

<h2 id="more">もっと先の遊び</h2>
<ul>
  <li><strong>まとめ買い</strong>：機械タブで ×1・×10・×100・最大 を選べます。</li>
  <li><strong>機械のまとめ</strong>：同じ層の同じ機械10台を、少し強い「改良型」1台にまとめられます。</li>
  <li><strong>層の設定</strong>：${fmtDepth(second.startDepth)}から、層ごとにオーバークロックやモジュールで機械の速さと電力を調整できます。</li>
  <li><strong>地底</strong>タブ：地底のワーム、季節の鉱石、部品を作る工房があります。</li>
  <li><strong>実績</strong>：1つにつき生産 +${Math.round(BALANCE.achievementBonus * 100)}%。実績タブで条件と進み具合が見られます。</li>
</ul>

<h2 id="idle">放置とセーブ</h2>
<p>ページを閉じているあいだも、最大${BALANCE.offlineCapHours}時間ぶん工場が動き、次に開いたときにまとめて受け取れます。この上限は強化で伸ばせます。</p>
<p>進み具合はブラウザに自動で保存され、さかのぼれる控えも取ってあります。ブラウザのデータを消すとセーブも消えるので、大事な工場は画面上の「書き出し」でファイルに残しておくと安心です。別の端末へは、書き出したファイルを「読み込み」で移せます。同じゲームを2つのタブで開くと、あとから開いた側は保存を止めて、上書きを防ぎます。</p>

<h2 id="keys">操作</h2>
<ul>
  <li><kbd>Space</kbd>：掘る（クリックと同じ）</li>
  <li><kbd>+</kbd> / <kbd>−</kbd>：マップの拡大・縮小（画面のボタンや、<kbd>Ctrl</kbd>＋ホイールでも）</li>
  <li><kbd>←</kbd> <kbd>→</kbd>：ショップのタブを選んでいるとき、隣のタブへ</li>
  <li>マップはドラッグかホイール（スマホは指でなぞる）で動かし、スマホはピンチで拡大・縮小できます。</li>
</ul>

<h2 id="tips">攻略のヒント</h2>
<ul>
  <li>稼ぎが伸びないときは、マップで赤い工程を探して、その工程の機械を足します。</li>
  <li>新しい層に着いたら、ショップの新しい機械を見てみましょう。浅い層の機械より効率の良いものが増えます。</li>
  <li>発電機は少し余裕を持たせておくと、電力不足で全体が遅くなるのを防げます。</li>
  <li>遊ぶ前に猫に餌をあげておくと、留守のあいだもしばらくボーナスが続きます。</li>
  <li>次の層までの時間は、上の帯の深さの横に出ます。掘削機の行には、買うとその時間がどれだけ縮むかも出ます。</li>
</ul>
`;
}
