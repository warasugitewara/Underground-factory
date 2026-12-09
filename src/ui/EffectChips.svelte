<script lang="ts">
  import { t } from "../content";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
  const chips = $derived(hud.view.chips);
</script>

{#if chips.length > 0}
  <ul class="hud-chips" aria-label={t("ui.effects")}>
    {#each chips as chip (chip.key)}
      <li
        class={chip.tone}
        title={chip.title}
        aria-label={chip.title ? `${chip.label}: ${chip.title}` : undefined}
      >
        {chip.label}
      </li>
    {/each}
  </ul>
{/if}
