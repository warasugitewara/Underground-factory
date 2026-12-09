<script lang="ts">
  import { t } from "../content";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
  const chips = $derived(hud.view.chips);
</script>

{#if chips.length > 0}
  <ul class="hud-chips" aria-label={t("ui.effects")}>
    {#each chips as chip (chip.key)}
      {#if chip.key === "ach"}
        <!-- 実績のチップを押すと、ショップの「実績」タブ（一覧と特典）が開く -->
        <li class="{chip.tone} action">
          <button title={t("ui.ach.open")} onclick={() => hud.openShopTab("achievements")}
            >{chip.label}</button
          >
        </li>
      {:else}
        <li
          class={chip.tone}
          title={chip.title}
          aria-label={chip.title ? `${chip.label}: ${chip.title}` : undefined}
        >
          {chip.label}
        </li>
      {/if}
    {/each}
  </ul>
{/if}
