<script lang="ts">
  import { t } from "../content";
  import { focusDialog, type HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    if (hud.restoreConfirm) hud.cancelRestore();
    else if (hud.resetConfirm) hud.cancelReset();
    else if (hud.balanceNotice) hud.dismissBalanceNotice();
  }
</script>

{#if hud.restoreConfirm}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="hud-dialog-backdrop" onkeydown={onKey}>
    <div
      class="hud-dialog"
      use:focusDialog
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="hud-restore-title"
      aria-describedby="hud-restore-body"
    >
      <h2 id="hud-restore-title">{t("ui.restore")}</h2>
      <p id="hud-restore-body">{t("ui.restore.body")}</p>
      <button class="btn" onclick={() => hud.downloadSave()}>{t("ui.reset.export")}</button>
      <div class="buttons">
        <button class="btn" onclick={() => hud.cancelRestore()}>{t("ui.cancel")}</button>
        <button class="btn btn-primary" onclick={() => hud.restoreBeforeReset()}
          >{t("ui.restore.run")}</button
        >
      </div>
    </div>
  </div>
{:else if hud.resetConfirm}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="hud-dialog-backdrop" onkeydown={onKey}>
    <div
      class="hud-dialog"
      use:focusDialog
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="hud-reset-title"
      aria-describedby="hud-reset-body"
    >
      <h2 id="hud-reset-title">{t("ui.reset.title")}</h2>
      <p id="hud-reset-body">{t("ui.reset.body")}</p>
      <p class="sub">
        {hud.resetKeepsEarlier ? t("ui.reset.backupEarlier") : t("ui.reset.backup")}
      </p>
      <button class="btn" onclick={() => hud.downloadSave()}>{t("ui.reset.export")}</button>
      <div class="buttons">
        <button class="btn" onclick={() => hud.cancelReset()}>{t("ui.cancel")}</button>
        <button class="btn btn-danger" onclick={() => hud.startOver()}>{t("ui.reset.run")}</button>
      </div>
    </div>
  </div>
{:else if hud.balanceNotice}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="hud-dialog-backdrop" onkeydown={onKey}>
    <div
      class="hud-dialog"
      use:focusDialog
      role="dialog"
      aria-modal="true"
      aria-labelledby="hud-balance-title"
      aria-describedby="hud-balance-body"
    >
      <h2 id="hud-balance-title">{t("ui.balance.title")}</h2>
      <p id="hud-balance-body">{t("ui.balance.body")}</p>
      <div class="buttons">
        <button class="btn btn-primary" onclick={() => hud.dismissBalanceNotice()}
          >{t("ui.balance.keep")}</button
        >
        <button class="btn" onclick={() => hud.askReset()}>{t("ui.balance.reset")}</button>
      </div>
    </div>
  </div>
{/if}
