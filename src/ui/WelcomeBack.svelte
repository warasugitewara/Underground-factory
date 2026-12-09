<script lang="ts">
  import { t } from "../content";
  import { formatDuration, formatJa } from "../core/numbers";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
  const rep = $derived(hud.welcome);
</script>

{#if rep}
  <div class="hud-welcome" role="status">
    <div>
      <div>
        {t("ui.welcome", { time: formatDuration(rep.elapsedMs), money: "" })}<b
          >{formatJa(rep.money)}</b
        >
      </div>
      {#if rep.appliedMs < rep.elapsedMs}
        <div class="extra">{t("ui.welcome.capped", { time: formatDuration(rep.appliedMs) })}</div>
      {/if}
      {#if rep.catFellAsleep}
        <div class="extra">{t("ui.welcome.catSlept")}</div>
      {/if}
    </div>
    <button class="btn btn-primary" onclick={() => hud.dismissWelcome()}>{t("ui.receive")}</button>
  </div>
{/if}
