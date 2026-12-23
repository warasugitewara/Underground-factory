<script lang="ts">
  import { t } from "../content";
  import { faceOnScreen, guideShift, guideText } from "./guide-view";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  /** 掘削面の上の案内（「ここをクリックして掘る」）の高さ（画面 px）。 */
  const HINT_ROOM = 40;
  /** 画面の下に空けておく高さ（猫・お知らせ、スマホの閉じたシート）。 */
  const BOTTOM_ROOM = 160;

  let box: HTMLElement | undefined = $state();
  /**
   * 掘削面（とその上の掘る案内）に重なったら、掘削面のすぐ下へずらす（掘削面はいつも見えるように）。
   * 下にも入らないときだけ隠す。
   */
  let shift = $state(0);
  let dodge = $state(false);

  const guide = $derived(hud.view.guide);
  const words = $derived(guide ? guideText(guide.line, hud.mobile, hud.game.content) : null);

  $effect(() => {
    const cam = hud.camera;
    // view は 10Hz で作り直されるので、深さが変わって掘削面が動いても測り直す
    void hud.view;
    if (!box || !cam) {
      shift = 0;
      dodge = false;
      return;
    }
    const r = box.getBoundingClientRect();
    // もとの場所で測る：画面でいま実際に掛かっているずらしを引く。shift を引くと、動いている途中
    // （0.15 秒）の分だけ場所を読み違え、ずらすのと戻すのを繰り返して帯が揺れ続けることがある
    const now = new DOMMatrixReadOnly(getComputedStyle(box).transform).m42;
    const natural = { x: r.left, y: r.top - now, w: r.width, h: r.height };
    const face = faceOnScreen(hud.game.state, hud.game.content, cam);
    // 掘削面と、その上に出る「ここをクリックして掘る」の行
    const zone = { x: face.x, y: face.y - HINT_ROOM, w: face.w, h: face.h + HINT_ROOM };
    const next = guideShift(natural, zone, window.innerHeight - BOTTOM_ROOM);
    dodge = next === null;
    shift = next ?? 0;
  });
</script>

{#if guide && words}
  <div
    class={["hud-guide", { dodge }]}
    style:transform={shift ? `translateY(${shift}px)` : undefined}
    bind:this={box}
    data-testid="guide"
  >
    <p role="status" aria-live="polite">
      {#if words.label}<span class="label">{words.label}</span>{/if}
      <span class="text">{words.text}</span>
    </p>
    <button class="close" aria-label={t("ui.guide.hide")} title={t("ui.guide.hide")} onclick={() => hud.hideGuide()}
      >×</button
    >
  </div>
{/if}
