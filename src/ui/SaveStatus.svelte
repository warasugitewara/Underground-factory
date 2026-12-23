<script lang="ts">
  import { t } from "../content";
  import { formatDuration } from "../core/numbers";
  import ExportDialog from "./ExportDialog.svelte";
  import GuideReview from "./GuideReview.svelte";
  import ImportDialog from "./ImportDialog.svelte";
  import SaveMenu from "./SaveMenu.svelte";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  let dialog: "export" | "import" | "more" | "guide" | null = $state(null);
  /** 書き出す文字（「書き出し」を押したときの工場）。 */
  let shareText = $state("");

  const st = $derived(hud.saveStatus);
  const text = $derived.by(() => {
    if (!st) return t("ui.savePending");
    if (st.kind === "failed") return t("ui.saveFailed");
    if (st.kind === "otherTab") return t(st.newer ? "ui.newerSave" : "ui.otherTab");
    const ago = hud.now - st.at;
    return ago < 5_000 ? t("ui.saved.justNow") : t("ui.saved", { time: formatDuration(ago) });
  });

  function openExport() {
    shareText = hud.exportText();
    dialog = "export";
  }
  function close() {
    dialog = null;
  }
</script>

{#if st?.kind === "otherTab"}
  <div class="hud-save other-tab" role="alert">
    <span data-testid="save-status">{text}</span>
    <button class="btn btn-primary" onclick={() => location.reload()}>{t("ui.reload")}</button>
    <!-- 別のタブで開かれていても、この画面の工場は書き出して残せる -->
    <button class="link-btn" onclick={openExport}>{t("ui.export")}</button>
  </div>
{:else}
  <div class="hud-save">
    <span
      class="status"
      class:failed={st?.kind === "failed"}
      role="status"
      title={text}
      data-testid="save-status"
      >{text}</span
    >
    <span class="actions">
      <button class="link-btn" onclick={openExport}>{t("ui.export")}</button>
      <button class="link-btn" disabled={!hud.canSave} onclick={() => (dialog = "import")}
        >{t("ui.import")}</button
      >
      <button
        class="link-btn"
        aria-haspopup="dialog"
        aria-label={t("ui.saveMenu.title")}
        onclick={() => (dialog = "more")}>{t("ui.saveMenu.more")}</button
      >
    </span>
  </div>
{/if}

{#if dialog === "more"}
  <SaveMenu {hud} onclose={close} onguide={() => (dialog = "guide")} />
{:else if dialog === "guide"}
  <GuideReview {hud} onclose={close} onback={() => (dialog = "more")} />
{:else if dialog === "export"}
  <ExportDialog {hud} {shareText} onclose={close} />
{:else if dialog === "import"}
  <ImportDialog {hud} onclose={close} />
{/if}
