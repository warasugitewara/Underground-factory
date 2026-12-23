<script lang="ts">
  // セーブの書き出し：ファイルに保存するか、文字でコピーする。
  import { t } from "../content";
  import Dialog from "./Dialog.svelte";
  import type { HudModel } from "./hud.svelte";

  let { hud, shareText, onclose }: { hud: HudModel; shareText: string; onclose: () => void } =
    $props();

  let copied = $state(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(shareText);
      copied = true;
    } catch {
      copied = false;
    }
  }
</script>

<Dialog labelledby="hud-export-title" {onclose}>
  <h2 id="hud-export-title">{t("ui.export")}</h2>
  <button class="btn btn-primary" onclick={() => hud.downloadSave()}>
    {t("ui.export.file")}
  </button>
  <p class="sub">{t("ui.export.text")}</p>
  <textarea readonly aria-label={t("ui.export.text")} value={shareText}></textarea>
  <div class="buttons">
    <button class="btn" onclick={copy}>{copied ? t("ui.copied") : t("ui.copy")}</button>
    <button class="btn" onclick={onclose}>{t("ui.close")}</button>
  </div>
</Dialog>
