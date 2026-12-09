<script lang="ts">
  import { t } from "../content";
  import { faceOnScreen, guideText, overlaps, type HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  let box: HTMLElement | undefined = $state();
  /** 掘削面の上に重なったら、案内のほうが消える（掘削面はいつも見えるように）。 */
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
    dodge = overlaps({ x: r.left, y: r.top, w: r.width, h: r.height }, face);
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
