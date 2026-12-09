<script lang="ts">
  import { t } from "../content";
  import { faceOnScreen, guideText, overlaps, type HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  /** 掘削面の上の案内（「ここをクリックして掘る」）の高さ（画面 px）。 */
  const HINT_ROOM = 40;

  let box: HTMLElement | undefined = $state();
  /** 掘削面（とその上の掘る案内）に重なったら、こちらが消える（掘削面はいつも見えるように）。 */
  let dodge = $state(false);

  const guide = $derived(hud.view.guide);
  const words = $derived(guide ? guideText(guide.line, hud.mobile, hud.game.content) : null);

  $effect(() => {
    const cam = hud.camera;
    // view は 10Hz で作り直されるので、深さが変わって掘削面が動いても測り直す
    void hud.view;
    if (!box || !cam) {
      dodge = false;
      return;
    }
    const r = box.getBoundingClientRect();
    const face = faceOnScreen(hud.game.state, hud.game.content, cam);
    // 掘削面と、その上に出る「ここをクリックして掘る」の行
    const zone = { x: face.x, y: face.y - HINT_ROOM, w: face.w, h: face.h + HINT_ROOM };
    dodge = overlaps({ x: r.left, y: r.top, w: r.width, h: r.height }, zone);
  });
</script>

{#if guide && words}
  <div class="hud-guide" class:dodge bind:this={box} data-testid="guide">
    <p role="status" aria-live="polite">
      {#if words.label}<span class="label">{words.label}</span>{/if}
      <span class="text">{words.text}</span>
    </p>
    <button class="close" aria-label={t("ui.guide.hide")} title={t("ui.guide.hide")} onclick={() => hud.hideGuide()}
      >×</button
    >
  </div>
{/if}
