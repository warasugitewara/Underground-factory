<script lang="ts">
  import { t } from "../content";
  import { formatJa } from "../core/numbers";
  import { focusDialog, type HudModel, type SaveSummary } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  const when = (ms: number) =>
    new Date(ms).toLocaleString("ja-JP", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  /** 2つのセーブのうち、これまでに稼いだお金が多いほう（同じならどちらでもない）。 */
  const ahead = $derived.by(() => {
    const inc = hud.incomingSave;
    if (!inc || inc.incoming.earned === inc.local.earned) return null;
    return inc.incoming.earned > inc.local.earned ? "incoming" : "local";
  });

  function onKey(e: KeyboardEvent) {
    if (e.key !== "Escape") return;
    if (hud.incomingSave) hud.declineHandoff();
    else if (hud.restoreConfirm) hud.cancelRestore();
    else if (hud.resetConfirm) hud.cancelReset();
    else if (hud.balanceNotice) hud.dismissBalanceNotice();
  }
</script>

{#snippet summary(title: string, s: SaveSummary, isAhead: boolean)}
  <div class="handoff-save" class:ahead={isAhead}>
    <h3>{title}</h3>
    <dl>
      <dt>{t("ui.handoff.earned")}</dt>
      <dd>{t("ui.moneyValue", { n: formatJa(s.earned) })}</dd>
      <dt>{t("ui.handoff.savedAt")}</dt>
      <dd>{when(s.savedAt)}</dd>
    </dl>
    {#if isAhead}<p class="note">{t("ui.handoff.ahead")}</p>{/if}
  </div>
{/snippet}

{#if hud.incomingSave}
  {@const inc = hud.incomingSave}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="hud-dialog-backdrop" onkeydown={onKey}>
    <div
      class="hud-dialog"
      use:focusDialog
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="hud-handoff-title"
      aria-describedby="hud-handoff-body"
      data-testid="handoff-dialog"
    >
      <h2 id="hud-handoff-title">{t("ui.handoff.title")}</h2>
      <p id="hud-handoff-body">{t("ui.handoff.body")}</p>
      <div class="handoff-compare">
        {@render summary(t("ui.handoff.incoming"), inc.incoming, ahead === "incoming")}
        {@render summary(t("ui.handoff.local"), inc.local, ahead === "local")}
      </div>
      <p class="sub">{t("ui.handoff.backup")}</p>
      <button class="btn" onclick={() => hud.downloadSave()}>{t("ui.reset.export")}</button>
      <div class="buttons">
        <button class="btn" onclick={() => hud.declineHandoff()}>{t("ui.handoff.keep")}</button>
        <button class="btn btn-primary" onclick={() => hud.acceptHandoff()}
          >{t("ui.handoff.use")}</button
        >
      </div>
    </div>
  </div>
{:else if hud.restoreConfirm}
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
