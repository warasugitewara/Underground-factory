<script lang="ts">
  import { t } from "../content";
  import { formatDepth, formatJa } from "../core/numbers";
  import { formatCount, type HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
  const v = $derived(hud.view);
  const showPower = $derived(v.powerGen > 0 || v.powerUse > 0);
  const short = $derived(v.powerUse > v.powerGen);
  const powerPct = $derived(
    v.powerGen > 0 ? Math.min(100, (v.powerUse / v.powerGen) * 100) : v.powerUse > 0 ? 100 : 0,
  );

  // 日付が変わったら、日付を少しのあいだ光らせる（開いたときは光らせない）
  const DAY_FLASH_MS = 2400;
  let shownDay = 0;
  let fresh = $state(false);
  let freshTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const day = v.clock.day;
    if (shownDay !== 0 && day !== shownDay) {
      fresh = true;
      clearTimeout(freshTimer);
      freshTimer = setTimeout(() => (fresh = false), DAY_FLASH_MS);
    }
    shownDay = day;
  });
  $effect(() => () => clearTimeout(freshTimer));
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
    <span class="res power" class:short>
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
  <span class="res clock {v.clock.period}" title={t("ui.clock.title")} data-testid="clock">
    <span class="label">{t(`ui.clock.period.${v.clock.period}`)}</span>
    <b class="clock-value" class:fresh
      >{t("ui.clock.day", { n: formatCount(v.clock.day) })} {v.clock.time}</b
    >
  </span>
</section>
