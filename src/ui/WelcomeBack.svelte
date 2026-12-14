<script lang="ts">
  import { t } from "../content";
  import { DAY_MS } from "../core/daytime";
  import { formatCount, formatDuration, formatJa } from "../core/numbers";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
  const rep = $derived(hud.welcome);
  // 留守のあいだに地上で何日すぎたか（24 分で一日。1日に満たなければ出さない）
  const days = $derived(rep ? Math.floor(rep.elapsedMs / DAY_MS) : 0);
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
      {#if days > 0}
        <div class="extra" data-testid="welcome-days">
          {t("ui.welcome.days", {
            n: formatCount(days),
            day: t("ui.clock.day", { n: formatCount(hud.view.clock.day) }),
            period: t(`ui.clock.period.${hud.view.clock.period}`),
          })}
        </div>
      {/if}
      {#if rep.catFellAsleep}
        <div class="extra">{t("ui.welcome.catSlept")}</div>
      {/if}
    </div>
    <button class="btn btn-primary" onclick={() => hud.dismissWelcome()}>{t("ui.receive")}</button>
  </div>
{/if}
