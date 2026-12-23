<script lang="ts">
  // やり直しにかかわる確認：前の工場に戻す・はじめから・調整のお知らせ（一度に1つ、上の順で先に出す）。
  import { t } from "../content";
  import Dialog from "./Dialog.svelte";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
</script>

{#if hud.restoreConfirm}
  <Dialog
    role="alertdialog"
    labelledby="hud-restore-title"
    describedby="hud-restore-body"
    onclose={() => hud.cancelRestore()}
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
  </Dialog>
{:else if hud.resetConfirm}
  <Dialog
    role="alertdialog"
    labelledby="hud-reset-title"
    describedby="hud-reset-body"
    onclose={() => hud.cancelReset()}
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
  </Dialog>
{:else if hud.balanceNotice}
  <Dialog
    labelledby="hud-balance-title"
    describedby="hud-balance-body"
    onclose={() => hud.dismissBalanceNotice()}
  >
    <h2 id="hud-balance-title">{t("ui.balance.title")}</h2>
    <p id="hud-balance-body">{t("ui.balance.body")}</p>
    <div class="buttons">
      <button class="btn btn-primary" onclick={() => hud.dismissBalanceNotice()}
        >{t("ui.balance.keep")}</button
      >
      <button class="btn" onclick={() => hud.askReset()}>{t("ui.balance.reset")}</button>
    </div>
  </Dialog>
{/if}
