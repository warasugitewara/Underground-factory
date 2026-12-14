<script lang="ts">
  import { t } from "../content";
  import { formatDuration } from "../core/numbers";
  import { focusDialog, guideReviewRows, type HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  /** ゲームの外の案内のページ（src/site）。同じタブで開く（離れるときに保存される）。 */
  const SITE_LINKS = [
    { path: "guide/", key: "ui.site.guide" },
    { path: "changelog/", key: "ui.site.changelog" },
    { path: "privacy/", key: "ui.site.privacy" },
    { path: "about/", key: "ui.site.about" },
  ] as const;
  const siteBase = import.meta.env.BASE_URL;

  let dialog: "export" | "import" | "more" | "guide" | null = $state(null);
  let shareText = $state("");
  let copied = $state(false);
  let pasted = $state("");
  let error = $state("");
  let fileInput: HTMLInputElement | undefined = $state();

  const st = $derived(hud.saveStatus);
  // 見返す案内：開いているあいだは view（10Hz）に合わせて済んだ印を更新する
  const reviewRows = $derived.by(() => {
    if (dialog !== "guide") return [];
    void hud.view;
    return guideReviewRows(hud.game.state, hud.game.content, hud.mobile);
  });
  const text = $derived.by(() => {
    if (!st) return t("ui.savePending");
    if (st.kind === "failed") return t("ui.saveFailed");
    if (st.kind === "otherTab") return t(st.newer ? "ui.newerSave" : "ui.otherTab");
    const ago = hud.now - st.at;
    return ago < 5_000 ? t("ui.saved.justNow") : t("ui.saved", { time: formatDuration(ago) });
  });

  function openExport() {
    shareText = hud.exportText();
    copied = false;
    dialog = "export";
  }
  function openImport() {
    pasted = "";
    error = "";
    dialog = "import";
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(shareText);
      copied = true;
    } catch {
      copied = false;
    }
  }
  function runImport(source: string) {
    const r = hud.importSave(source);
    if (r.ok) dialog = null;
    else error = r.message;
  }
  async function pickFile(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    runImport(await file.text());
  }
  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") dialog = null;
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
      <button class="link-btn" disabled={!hud.canSave} onclick={openImport}>{t("ui.import")}</button>
      <button
        class="link-btn"
        aria-haspopup="dialog"
        aria-label={t("ui.saveMenu.title")}
        onclick={() => (dialog = "more")}>{t("ui.saveMenu.more")}</button
      >
    </span>
  </div>
{/if}

{#if dialog}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="hud-dialog-backdrop" onkeydown={onKey}>
    {#if dialog === "more"}
      <div class="hud-dialog" use:focusDialog role="dialog" aria-modal="true" aria-labelledby="hud-more-title">
        <h2 id="hud-more-title">{t("ui.saveMenu.title")}</h2>
        <button
          class="btn"
          disabled={!hud.canSave}
          onclick={() => {
            dialog = null;
            hud.askReset();
          }}>{t("ui.reset")}</button
        >
        <!-- 遊び方の案内は、隠していても終わっていても、いつでも見返せる（試遊の声） -->
        <button class="btn" onclick={() => (dialog = "guide")}>{t("ui.guide.review")}</button>
        {#if hud.view.guideHidden}
          <button
            class="btn"
            onclick={() => {
              dialog = null;
              hud.showGuide();
            }}>{t("ui.guide.show")}</button
          >
        {/if}
        {#if hud.hasBeforeReset}
          <button
            class="btn"
            disabled={!hud.canSave}
            onclick={() => {
              dialog = null;
              hud.askRestore();
            }}>{t("ui.restore")}</button
          >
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
          <button class="btn" onclick={() => (dialog = null)}>{t("ui.close")}</button>
        </div>
      </div>
    {:else if dialog === "guide"}
      <div class="hud-dialog" use:focusDialog role="dialog" aria-modal="true" aria-labelledby="hud-guide-title">
        <h2 id="hud-guide-title">{t("ui.guide.review.title")}</h2>
        <p class="sub">{t("ui.guide.review.note")}</p>
        <ol class="guide-review" data-testid="guide-review">
          {#each reviewRows as r (r.id)}
            <li class={r.state}>
              <span class="n">{r.n}</span>
              <span class="text">{r.text}</span>
              <span class="state">{t(`ui.guide.review.${r.state}`)}</span>
            </li>
          {/each}
        </ol>
        <div class="buttons">
          {#if hud.view.guideHidden}
            <button
              class="btn"
              onclick={() => {
                dialog = null;
                hud.showGuide();
              }}>{t("ui.guide.show")}</button
            >
          {/if}
          <button class="btn" onclick={() => (dialog = "more")}>{t("ui.back")}</button>
          <button class="btn" onclick={() => (dialog = null)}>{t("ui.close")}</button>
        </div>
      </div>
    {:else if dialog === "export"}
      <div class="hud-dialog" use:focusDialog role="dialog" aria-modal="true" aria-labelledby="hud-export-title">
        <h2 id="hud-export-title">{t("ui.export")}</h2>
        <button class="btn btn-primary" onclick={() => hud.downloadSave()}>
          {t("ui.export.file")}
        </button>
        <p class="sub">{t("ui.export.text")}</p>
        <textarea readonly aria-label={t("ui.export.text")} value={shareText}></textarea>
        <div class="buttons">
          <button class="btn" onclick={copy}>{copied ? t("ui.copied") : t("ui.copy")}</button>
          <button class="btn" onclick={() => (dialog = null)}>{t("ui.close")}</button>
        </div>
      </div>
    {:else}
      <div class="hud-dialog" use:focusDialog role="dialog" aria-modal="true" aria-labelledby="hud-import-title">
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
          <button class="btn" onclick={() => (dialog = null)}>{t("ui.cancel")}</button>
          <button
            class="btn btn-primary"
            disabled={pasted.trim() === ""}
            onclick={() => runImport(pasted)}>{t("ui.import.run")}</button
          >
        </div>
      </div>
    {/if}
  </div>
{/if}
