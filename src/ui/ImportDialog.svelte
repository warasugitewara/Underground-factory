<script lang="ts">
  // セーブの読み込み：ファイルを選ぶか、書き出した文字を貼る。読めなければ、わけを出して開いたままにする。
  import { t } from "../content";
  import Dialog from "./Dialog.svelte";
  import type { HudModel } from "./hud.svelte";

  let { hud, onclose }: { hud: HudModel; onclose: () => void } = $props();

  let pasted = $state("");
  let error = $state("");
  let fileInput: HTMLInputElement | undefined = $state();
  /**
   * 選んだファイル。読んでいるあいだに「やめる」で閉じたか、別のファイルを選び直したら、読み終わっても
   * 取り込まない（やめたのに、いまの工場が置き換わってしまわないように）。
   */
  let picked: File | undefined;
  $effect(() => () => {
    picked = undefined;
  });

  function runImport(source: string) {
    const r = hud.importSave(source);
    if (r.ok) onclose();
    else error = r.message;
  }
  async function pickFile(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    picked = file;
    const source = await file.text();
    if (picked === file) runImport(source);
  }
</script>

<Dialog labelledby="hud-import-title" {onclose}>
  <h2 id="hud-import-title">{t("ui.import.title")}</h2>
  <p class="sub">{t("ui.import.warn")}</p>
  <input
    bind:this={fileInput}
    type="file"
    accept=".json,application/json,text/plain"
    class="sr-only"
    tabindex="-1"
    onchange={pickFile}
  />
  <button class="btn" onclick={() => fileInput?.click()}>{t("ui.import.file")}</button>
  <textarea
    aria-label={t("ui.import.paste")}
    placeholder={t("ui.import.paste")}
    bind:value={pasted}
  ></textarea>
  {#if error}
    <p class="error" role="alert">{error}</p>
  {/if}
  <div class="buttons">
    <button class="btn" onclick={onclose}>{t("ui.cancel")}</button>
    <button
      class="btn btn-primary"
      disabled={pasted.trim() === ""}
      onclick={() => runImport(pasted)}>{t("ui.import.run")}</button
    >
  </div>
</Dialog>
