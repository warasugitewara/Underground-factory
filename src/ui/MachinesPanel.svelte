<script lang="ts">
  // ショップの「機械」タブ：まとめ買いの数・速さの単位・置く層とその設定・機械の行。
  import { t } from "../content";
  import LayerSettings from "./LayerSettings.svelte";
  import LockedRows from "./LockedRows.svelte";
  import ShopRows from "./ShopRows.svelte";
  import { BUY_AMOUNTS } from "./buy-amount";
  import { bottleneckText, type ShopRow } from "./hud-view";
  import type { HudModel } from "./hud.svelte";
  import { RATE_UNITS } from "./rate-unit";
  import type { MergeRow } from "./shop-rows";

  let {
    hud,
    target,
  }: {
    hud: HudModel;
    /** 案内が指している機械。 */
    target: string | null;
  } = $props();

  const v = $derived(hud.view);
  /** 機械を置く層（値段と台数もこの層のもの）。 */
  const layer = $derived(v.placeLayer);
  const bottleneck = $derived(bottleneckText(v.lines.find((l) => l.layer === layer)));

  /** 買う・まとめる場所：層に置く機械は置く層、そのほかは地上か最前線。 */
  function placeOf(row: ShopRow): string {
    return row.placement === "layer" || !row.placement ? layer : row.placement;
  }
  function buy(row: ShopRow) {
    hud.act((g) => g.buyMachines(row.id, placeOf(row), row.buyCount ?? 1));
  }
  function merge(row: ShopRow, mg: MergeRow) {
    hud.act((g) => g.mergeMachines(row.id, placeOf(row), mg.tier, mg.count));
  }
</script>

<div class="hud-amount" role="group" aria-label={t("ui.amount")}>
  <span class="label">{t("ui.amount")}</span>
  {#each BUY_AMOUNTS as a (a)}
    <button
      aria-pressed={v.buyAmount === a}
      title={a === "max" ? t("ui.amount.maxLabel") : undefined}
      onclick={() => hud.setBuyAmount(a)}>{t(`ui.amount.${a}`)}</button
    >
  {/each}
</div>
<div class="hud-amount" role="group" aria-label={t("ui.rateUnit")} data-rate-unit={v.rateUnit}>
  <span class="label">{t("ui.rateUnit")}</span>
  {#each RATE_UNITS as u (u)}
    <button aria-pressed={v.rateUnit === u} onclick={() => hud.setRateUnit(u)}
      >{t(`ui.rateUnit.${u}`)}</button
    >
  {/each}
</div>
{#if bottleneck}
  <div class="hud-bottleneck">{bottleneck}</div>
{/if}
<div class="hud-layers" role="group" aria-label={t("ui.placeLayer")}>
  <span class="label">{t("ui.placeLayer")}</span>
  {#each v.layers as l (l.id)}
    <button aria-pressed={l.id === layer} onclick={() => hud.setPlaceLayer(l.id)}
      >{l.name}{#if l.earn && hud.showNumbers}<small class="earn" data-earn>{l.earn}</small>{/if}</button
    >
  {/each}
</div>
{#if v.processLine}
  <!-- 鉱石処理（鉱石処理の研究のあと）：置く層の品物の値段の倍率と、材料が足りない段 -->
  <div class="hud-process" data-process-line={v.processLine.layer}>
    <div class="mul">{v.processLine.text}</div>
    {#each v.processLine.short as line (line)}
      <div class="short">{line}</div>
    {/each}
  </div>
{/if}
{#if v.layerSettings}
  <LayerSettings {hud} ls={v.layerSettings} />
{/if}
<ShopRows {hud} rows={v.machines} {buy} {merge} countLabel={(n) => t("ui.owned", { n })} {target} />
<LockedRows rows={v.machinesLocked} />
