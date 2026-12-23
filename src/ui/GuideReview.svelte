<script lang="ts">
  // 見返す案内（「その他」→「遊び方のガイドを見る」）：全部の手順を、済んだ印つきで並べる。
  import { t } from "../content";
  import Dialog from "./Dialog.svelte";
  import { guideReviewRows } from "./guide-view";
  import type { HudModel } from "./hud.svelte";

  let { hud, onclose, onback }: { hud: HudModel; onclose: () => void; onback: () => void } =
    $props();

  // 開いているあいだは view（10Hz）に合わせて済んだ印を更新する
  const rows = $derived.by(() => {
    void hud.view;
    return guideReviewRows(hud.game.state, hud.game.content, hud.mobile);
  });

  function showGuide() {
    onclose();
    hud.showGuide();
  }
</script>

<Dialog labelledby="hud-guide-title" {onclose}>
  <h2 id="hud-guide-title">{t("ui.guide.review.title")}</h2>
  <p class="sub">{t("ui.guide.review.note")}</p>
  <ol class="guide-review" data-testid="guide-review">
    {#each rows as r (r.id)}
      <li class={r.state}>
        <span class="n">{r.n}</span>
        <span class="text">{r.text}</span>
        <span class="state">{t(`ui.guide.review.${r.state}`)}</span>
      </li>
    {/each}
  </ol>
  <div class="buttons">
    {#if hud.view.guideHidden}
      <button class="btn" onclick={showGuide}>{t("ui.guide.show")}</button>
    {/if}
    <button class="btn" onclick={onback}>{t("ui.back")}</button>
    <button class="btn" onclick={onclose}>{t("ui.close")}</button>
  </div>
</Dialog>
