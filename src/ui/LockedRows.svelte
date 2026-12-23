<script lang="ts">
  // まだ買えないもの（近いものから数件、「？？？」と条件だけ）。
  import type { LockedRow } from "./locked-rows";

  let { rows }: { rows: LockedRow[] } = $props();
</script>

{#each rows as row (row.id)}
  <div class="hud-locked">{row.text}</div>
{/each}
