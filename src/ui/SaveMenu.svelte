<script lang="ts">
  // 保存の行の「その他」：はじめから・案内・前の工場に戻す・ゲームの外の案内のページ。
  import { t } from "../content";
  import Dialog from "./Dialog.svelte";
  import type { HudModel } from "./hud.svelte";

  let { hud, onclose, onguide }: { hud: HudModel; onclose: () => void; onguide: () => void } =
    $props();

  /** ゲームの外の案内のページ（src/site）。同じタブで開く（離れるときに保存される）。 */
  const SITE_LINKS = [
    { path: "guide/", key: "ui.site.guide" },
    { path: "changelog/", key: "ui.site.changelog" },
    { path: "privacy/", key: "ui.site.privacy" },
    { path: "about/", key: "ui.site.about" },
  ] as const;
  const siteBase = import.meta.env.BASE_URL;

  // どれも、ここを閉じてから次を出す
  function askReset() {
    onclose();
    hud.askReset();
  }
  function showGuide() {
    onclose();
    hud.showGuide();
  }
  function askRestore() {
    onclose();
    hud.askRestore();
  }
</script>

<Dialog labelledby="hud-more-title" {onclose}>
  <h2 id="hud-more-title">{t("ui.saveMenu.title")}</h2>
  <button class="btn" disabled={!hud.canSave} onclick={askReset}>{t("ui.reset")}</button>
  <!-- 遊び方の案内は、隠していても終わっていても、いつでも見返せる（試遊の声） -->
  <button class="btn" onclick={onguide}>{t("ui.guide.review")}</button>
  {#if hud.view.guideHidden}
    <button class="btn" onclick={showGuide}>{t("ui.guide.show")}</button>
  {/if}
  {#if hud.hasBeforeReset}
    <button class="btn" disabled={!hud.canSave} onclick={askRestore}>{t("ui.restore")}</button>
  {/if}
  <nav class="site-links" aria-label={t("ui.site.nav")}>
    <h3>{t("ui.site.nav")}</h3>
    <ul>
      {#each SITE_LINKS as l (l.path)}
        <li><a href={siteBase + l.path}>{t(l.key)}</a></li>
      {/each}
    </ul>
  </nav>
  <div class="buttons">
    <button class="btn" onclick={onclose}>{t("ui.close")}</button>
  </div>
</Dialog>
