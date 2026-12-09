<script lang="ts">
  import { t } from "../content";
  import SaveStatus from "./SaveStatus.svelte";
  import { bottleneckText, focusDialog, formatCount, type HudModel, type LockedRow, type ShopRow } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  type Tab = "machines" | "effects" | "cat" | "prestige";
  const TABS: Tab[] = ["machines", "effects", "cat", "prestige"];

  let tab: Tab = $state("machines");
  /** スマホのシートが開いているか（PC では常に開いて見える）。 */
  let open = $state(false);
  let confirming = $state(false);

  const v = $derived(hud.view);
  /** 機械を置く層（値段と台数もこの層のもの）。 */
  const layer = $derived(v.placeLayer);
  const bottleneck = $derived(bottleneckText(v.lines.find((l) => l.layer === layer)));
  /** 案内が指している機械（ショップの行をそっと光らせる）。 */
  const guideMachine = $derived(v.guide?.target.kind === "machine" ? v.guide.target.id : null);

  function selectTab(next: Tab) {
    if (hud.mobile && open && tab === next) open = false;
    else open = true;
    tab = next;
  }
  function buyMachine(row: ShopRow) {
    const where = row.placement === "layer" || !row.placement ? layer : row.placement;
    hud.act((g) => g.buyMachine(row.id, where));
  }
  function relocate() {
    confirming = false;
    const n = hud.relocate();
    if (n > 0) hud.toast(t("ui.bp.gained", { n: formatCount(n) }));
  }
</script>

{#snippet rows(
  list: ShopRow[],
  buy: (row: ShopRow) => void,
  countLabel?: (n: number) => string,
  target?: string | null,
)}
  {#each list as row (row.id)}
    <div class="hud-row" class:guide-target={target === row.id}>
      <div class="info">
        <div class="name">
          {row.name}{#if row.count !== undefined && countLabel}<span class="count"
              >{countLabel(row.count)}</span
            >{/if}
        </div>
        <div class="desc">{row.desc}</div>
        {#if row.placement === "surface" || row.placement === "frontier"}
          <div class="where">{t(`ui.placement.${row.placement}`)}</div>
        {/if}
      </div>
      <button
        class="price"
        disabled={!row.affordable}
        aria-label={t("ui.buyFor", { name: row.name, cost: row.costText })}
        onclick={() => buy(row)}>{row.costText}</button
      >
    </div>
  {/each}
{/snippet}

{#snippet locked(list: LockedRow[])}
  {#each list as row (row.id)}
    <div class="hud-locked">{row.text}</div>
  {/each}
{/snippet}

<aside class="hud-shop" class:open aria-label={t("ui.shop")}>
  <SaveStatus {hud} />
  <div class="hud-tabs" role="tablist">
    {#each TABS as id (id)}
      <button
        role="tab"
        id="hud-tab-{id}"
        aria-selected={tab === id && (open || !hud.mobile)}
        class:guide-target={id === "machines" &&
          guideMachine !== null &&
          (tab !== "machines" || (hud.mobile && !open))}
        aria-controls="hud-shop-body"
        onclick={() => selectTab(id)}>{t(`ui.tab.${id}`)}</button
      >
    {/each}
    {#if hud.mobile && open}
      <button class="sheet-close" aria-label={t("ui.sheet.close")} onclick={() => (open = false)}
        >▾</button
      >
    {/if}
  </div>

  <div class="hud-shop-body" id="hud-shop-body" role="tabpanel" aria-labelledby="hud-tab-{tab}">
    {#if tab === "machines"}
      {#if bottleneck}
        <div class="hud-bottleneck">{bottleneck}</div>
      {/if}
      <div class="hud-layers" role="group" aria-label={t("ui.placeLayer")}>
        <span class="label">{t("ui.placeLayer")}</span>
        {#each v.layers as l (l.id)}
          <button aria-pressed={l.id === layer} onclick={() => hud.setPlaceLayer(l.id)}>{l.name}</button>
        {/each}
      </div>
      {@render rows(v.machines, buyMachine, (n) => t("ui.owned", { n }), guideMachine)}
      {@render locked(v.machinesLocked)}
    {:else if tab === "effects"}
      {#if v.upgrades.length === 0}
        <p class="hud-note">{t("ui.upgrades.none")}</p>
      {/if}
      {@render rows(v.upgrades, (row) => hud.act((g) => g.buyUpgrade(row.id)))}
      {@render locked(v.upgradesLocked)}
      {#if v.upgradesOwned > 0}
        <p class="hud-note">{t("ui.upgrades.owned", { n: v.upgradesOwned })}</p>
      {/if}
    {:else if tab === "cat"}
      <div class="hud-big">{t("ui.cat.have", { n: formatCount(v.catPoints) })}</div>
      <h3>{t("ui.cat.upgrades")}</h3>
      {@render rows(v.catUpgrades, (row) => hud.act((g) => g.buyCatUpgrade(row.id)))}
      {#if v.catUpgradesOwned > 0}
        <p class="hud-note">{t("ui.cat.upgradesOwned", { n: v.catUpgradesOwned })}</p>
      {/if}
      <h3>{t("ui.cat.levels")}</h3>
      {#if v.levels.length === 0}
        <p class="hud-note">{t("ui.cat.levelsNone")}</p>
      {/if}
      {@render rows(
        v.levels,
        (row) => hud.act((g) => g.levelMachine(row.id)),
        (n) => t("ui.level.value", { n }),
      )}
    {:else}
      <div class="hud-big">{t("ui.bp.pending", { n: formatCount(v.blueprints.pending) })}</div>
      <p class="hud-note">
        {t("ui.bp.have", {
          unspent: formatCount(v.blueprints.unspent),
          total: formatCount(v.blueprints.total),
        })}
      </p>
      <p class="hud-note">{v.blueprints.pending > 0 ? t("ui.bp.desc") : t("ui.bp.none")}</p>
      <button
        class="btn btn-primary"
        disabled={v.blueprints.pending <= 0}
        onclick={() => (confirming = true)}>{t("ui.relocate")}</button
      >
      <h3>{t("ui.bp.upgrades")}</h3>
      {@render rows(v.bpUpgrades, (row) => hud.act((g) => g.buyBlueprintUpgrade(row.id)))}
      {@render locked(v.bpUpgradesLocked)}
    {/if}
  </div>
</aside>

{#if confirming}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="hud-dialog-backdrop" onkeydown={(e) => e.key === "Escape" && (confirming = false)}>
    <div class="hud-dialog" use:focusDialog role="alertdialog" aria-modal="true" aria-labelledby="hud-relocate-q">
      <h2>{t("ui.relocate")}</h2>
      <p id="hud-relocate-q">{t("ui.bp.confirm", { n: formatCount(v.blueprints.pending) })}</p>
      <div class="buttons">
        <button class="btn" onclick={() => (confirming = false)}>{t("ui.cancel")}</button>
        <button class="btn btn-primary" onclick={relocate}>{t("ui.bp.yes")}</button>
      </div>
    </div>
  </div>
{/if}
