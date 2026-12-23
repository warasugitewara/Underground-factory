<script lang="ts">
  import { t } from "../content";
  import { formatCount } from "../core/numbers";
  import AchievementsPanel from "./AchievementsPanel.svelte";
  import CatPanel from "./CatPanel.svelte";
  import CityPanel from "./CityPanel.svelte";
  import Dialog from "./Dialog.svelte";
  import EffectsPanel from "./EffectsPanel.svelte";
  import ExtrasPanel from "./ExtrasPanel.svelte";
  import MachinesPanel from "./MachinesPanel.svelte";
  import PrestigePanel from "./PrestigePanel.svelte";
  import SaveStatus from "./SaveStatus.svelte";
  import { shopTabs, type ShopTab } from "./hud-view";
  import type { HudModel } from "./hud.svelte";
  import { rovingTab, tabKey } from "./keys";

  let { hud }: { hud: HudModel } = $props();

  /** 「都市」（2周目から）と「地底」（ワーム・工房・季節の鉱石）は、使えるようになってから出す。 */
  const TABS = $derived<ShopTab[]>(shopTabs(hud.view.cityTab, hud.view.extrasTab));

  /** タブとスマホのシートの開閉は HUD が持つ（実績のチップからも開くため）。 */
  const tab = $derived(hud.shopTab);
  /** Tab キーで止まるタブ（開いているタブが並びに無ければ、いちばん前）。 */
  const focusTab = $derived(rovingTab(TABS, tab));
  const open = $derived(hud.shopOpen);
  let confirming = $state(false);

  const v = $derived(hud.view);
  /** 案内が指している機械（ショップの行をそっと光らせる）。 */
  const guideMachine = $derived(v.guide?.target.kind === "machine" ? v.guide.target.id : null);

  function selectTab(next: ShopTab) {
    hud.shopOpen = !(hud.mobile && open && tab === next);
    hud.shopTab = next;
  }
  /** タブの並びの矢印キー：隣のタブを開いて、そのタブにフォーカスを移す（スマホではシートも開く）。 */
  function onTabKey(e: KeyboardEvent) {
    const onTab = e.target instanceof Element && e.target.getAttribute("role") === "tab";
    const next = tabKey(TABS, tab, e, onTab);
    if (!next) return;
    e.preventDefault();
    hud.openShopTab(next);
    document.getElementById(`hud-tab-${next}`)?.focus();
  }
  function relocate() {
    confirming = false;
    const n = hud.relocate();
    if (n > 0) hud.toast(t("ui.bp.gained", { n: formatCount(n) }));
  }
</script>

<aside class={["hud-shop", { open }]} aria-label={t("ui.shop")}>
  <SaveStatus {hud} />
  <div class="hud-tabs" role="tablist" tabindex="-1" onkeydown={onTabKey}>
    {#each TABS as id (id)}
      <button
        role="tab"
        id="hud-tab-{id}"
        tabindex={focusTab === id ? 0 : -1}
        aria-selected={tab === id && (open || !hud.mobile)}
        class={{
          "guide-target":
            id === "machines" &&
            guideMachine !== null &&
            (tab !== "machines" || (hud.mobile && !open)),
        }}
        aria-controls="hud-shop-body"
        onclick={() => selectTab(id)}>{t(`ui.tab.${id}`)}</button
      >
    {/each}
    {#if hud.mobile && open}
      <button class="sheet-close" aria-label={t("ui.sheet.close")} onclick={() => (hud.shopOpen = false)}
        >▾</button
      >
    {/if}
  </div>

  <div class="hud-shop-body" id="hud-shop-body" role="tabpanel" aria-labelledby="hud-tab-{tab}">
    {#if tab === "machines"}
      <MachinesPanel {hud} target={guideMachine} />
    {:else if tab === "effects"}
      <EffectsPanel {hud} />
    {:else if tab === "cat"}
      <CatPanel {hud} />
    {:else if tab === "extras"}
      {#if v.extras}
        <ExtrasPanel {hud} x={v.extras} />
      {/if}
    {:else if tab === "city"}
      {#if v.city}
        <CityPanel {hud} city={v.city} />
      {/if}
    {:else if tab === "achievements"}
      <AchievementsPanel {hud} />
    {:else}
      <PrestigePanel {hud} onrelocate={() => (confirming = true)} />
    {/if}
  </div>
</aside>

{#if confirming}
  <Dialog role="alertdialog" labelledby="hud-relocate-q" onclose={() => (confirming = false)}>
    <h2>{t("ui.relocate")}</h2>
    <p id="hud-relocate-q">{t("ui.bp.confirm", { n: formatCount(v.blueprints.pending) })}</p>
    <div class="buttons">
      <button class="btn" onclick={() => (confirming = false)}>{t("ui.cancel")}</button>
      <button class="btn btn-primary" onclick={relocate}>{t("ui.bp.yes")}</button>
    </div>
  </Dialog>
{/if}
