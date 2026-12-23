<script lang="ts">
  // ショップの「猫」タブ：猫ポイントで買う、猫の強化と機械のレベル上げ。
  import { t } from "../content";
  import { formatCount } from "../core/numbers";
  import ShopRows from "./ShopRows.svelte";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  const v = $derived(hud.view);
</script>

<div class="hud-big">{t("ui.cat.have", { n: formatCount(v.catPoints) })}</div>
<h3>{t("ui.cat.upgrades")}</h3>
<ShopRows {hud} rows={v.catUpgrades} buy={(row) => hud.act((g) => g.buyCatUpgrade(row.id))} />
{#if v.catUpgradesOwned > 0}
  <p class="hud-note">{t("ui.cat.upgradesOwned", { n: v.catUpgradesOwned })}</p>
{/if}
<h3>{t("ui.cat.levels")}</h3>
{#if v.levels.length === 0}
  <p class="hud-note">{t("ui.cat.levelsNone")}</p>
{/if}
<ShopRows
  {hud}
  rows={v.levels}
  buy={(row) => hud.act((g) => g.levelMachine(row.id))}
  countLabel={(n) => t("ui.level.value", { n })}
/>
