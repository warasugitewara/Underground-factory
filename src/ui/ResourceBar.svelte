<script lang="ts">
  import { t } from "../content";
  import { formatCount, formatDepth, formatJa } from "../core/numbers";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
  const v = $derived(hud.view);
  const showPower = $derived(v.powerGen > 0 || v.powerUse > 0);
  const short = $derived(v.powerUse > v.powerGen);
  const powerPct = $derived(
    v.powerGen > 0 ? Math.min(100, (v.powerUse / v.powerGen) * 100) : v.powerUse > 0 ? 100 : 0,
  );

</script>

<section class="hud-resources" aria-label={t("ui.resources")}>
  <span class="title">{t("app.title")}</span>
  <span class="res money">
    <span class="label">{t("ui.money")}</span>
    <b data-testid="money">{t("ui.moneyValue", { n: formatJa(v.money) })}</b>
    <span class="sub">{t("ui.perSec", { rate: formatJa(v.moneyPerSec) })}</span>
  </span>
  <span class="res">
    <span class="label">{t("ui.ore")}</span>
    <span class="sub num">{t("ui.perSec", { rate: formatJa(v.orePerSec) })}</span>
  </span>
  {#if showPower}
    <span class={["res power", { short }]}>
      <span class="label">{t("ui.power")}</span>
      <b>{formatCount(v.powerUse)}/{formatCount(v.powerGen)}</b>
      <span class="bar" role="presentation"><i style:width="{powerPct}%"></i></span>
    </span>
  {/if}
  <span class="res">
    <span class="label">{t("ui.catPointsShort")}</span>
    <b>{formatCount(v.catPoints)}</b>
  </span>
  <span class="res depth">
    <span class="label">{t("ui.depth")}</span>
    <b class="depth-value">{t("ui.depthValue", { n: formatDepth(v.depth) })}</b>
    {#if v.nextLayer}
      <span class="sub next" data-testid="next-layer">{v.nextLayer}</span>
    {/if}
  </span>
</section>
