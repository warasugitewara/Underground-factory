<script lang="ts">
  // ショップの「効果」タブ：お金で買う強化。買ったものは消えて、数だけ残る。
  import { t } from "../content";
  import LockedRows from "./LockedRows.svelte";
  import ShopRows from "./ShopRows.svelte";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  const v = $derived(hud.view);
</script>

{#if v.upgrades.length === 0}
  <p class="hud-note">{t("ui.upgrades.none")}</p>
{/if}
<ShopRows {hud} rows={v.upgrades} buy={(row) => hud.act((g) => g.buyUpgrade(row.id))} />
<LockedRows rows={v.upgradesLocked} />
{#if v.upgradesOwned > 0}
  <p class="hud-note">{t("ui.upgrades.owned", { n: v.upgradesOwned })}</p>
{/if}
