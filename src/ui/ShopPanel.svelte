<script lang="ts">
  import { t } from "../content";
  import CityPanel from "./CityPanel.svelte";
  import ExtrasPanel from "./ExtrasPanel.svelte";
  import SaveStatus from "./SaveStatus.svelte";
  import { BUY_AMOUNTS } from "./buy-amount";
  import { rovingTab, tabKey } from "./keys";
  import { RATE_UNITS } from "./rate-unit";
  import type { MergeRow } from "./shop-rows";
  import {
    bottleneckText,
    focusDialog,
    formatCount,
    shopTabs,
    type HudModel,
    type LockedRow,
    type ShopRow,
    type ShopTab,
  } from "./hud.svelte";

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
  /** 機械を置く層（値段と台数もこの層のもの）。 */
  const layer = $derived(v.placeLayer);
  const bottleneck = $derived(bottleneckText(v.lines.find((l) => l.layer === layer)));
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
  function buyMachine(row: ShopRow) {
    const where = row.placement === "layer" || !row.placement ? layer : row.placement;
    hud.act((g) => g.buyMachines(row.id, where, row.buyCount ?? 1));
  }
  function mergeMachines(row: ShopRow, mg: MergeRow) {
    const where = row.placement === "layer" || !row.placement ? layer : row.placement;
    hud.act((g) => g.mergeMachines(row.id, where, mg.tier, mg.count));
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
    {@const away = row.home !== undefined && !row.home.here}
    <div class="hud-row" class:guide-target={target === row.id} class:away data-machine={row.id}>
      <div class="info">
        <div class="name">
          {row.name}{#if row.count !== undefined && countLabel}<span class="count"
              >{countLabel(row.count)}</span
            >{/if}
        </div>
        <div class="desc">{row.desc}</div>
        {#if row.home}
          <div class="where" class:only={away}>{row.home.why}</div>
        {:else if row.placement === "surface" || row.placement === "frontier"}
          <div class="where">{t(`ui.placement.${row.placement}`)}</div>
        {/if}
        {#if row.effect && !away}
          <div class="effect {row.effect.tone}" data-effect>{row.effect.text}</div>
        {/if}
        {#if row.saved && !away}
          <div class="effect {row.saved.tone}" data-saved>{row.saved.text}</div>
        {/if}
      </div>
      {#if row.home && away}
        <!-- ほかの層では買えない：置く層をその層へ切り替える -->
        <button
          class="price go"
          disabled={!row.home.open}
          aria-label={row.home.goLabel}
          onclick={() => hud.setPlaceLayer(row.home!.layer)}>{row.home.go}</button
        >
      {:else}
        {@const wait = !row.affordable ? row.wait : undefined}
        <button
          class="price"
          disabled={!row.affordable}
          aria-label={row.amountText
            ? t("ui.buyForN", { name: row.name, n: row.buyCount ?? 1, cost: row.costText })
            : t("ui.buyFor", { name: row.name, cost: row.costText })}
          aria-describedby={wait ? `hud-wait-${row.id}` : undefined}
          onclick={() => buy(row)}
          >{#if row.amountText}<span class="n">{row.amountText}</span>{/if}{row.costText}{#if wait}<span
              class="wait"
              id="hud-wait-{row.id}">{wait}</span
            >{/if}</button
        >
      {/if}
    </div>
    {#if row.merges && !away}
      <!-- 同じ種類の機械が10台以上：改良型・上位型にまとめる（台数分はそのまま、生産が増えて電力が減る） -->
      {#each row.merges as mg (mg.tier)}
        {@const wait = !mg.affordable ? mg.wait : undefined}
        <div class="hud-row hud-merge" data-merge="{row.id}:{mg.tier}">
          <div class="info">
            <div class="label">{mg.label}</div>
            {#if mg.effect}
              <div class="effect {mg.effect.tone}" data-effect>{mg.effect.text}</div>
            {/if}
            {#if mg.saved}
              <div class="effect {mg.saved.tone}" data-saved>{mg.saved.text}</div>
            {/if}
          </div>
          <button
            class="price"
            disabled={!mg.affordable}
            aria-label={mg.ariaLabel}
            aria-describedby={wait ? `hud-wait-${row.id}-t${mg.tier}` : undefined}
            onclick={() => mergeMachines(row, mg)}
            >{#if mg.amountText}<span class="n">{mg.amountText}</span>{/if}{mg.costText}{#if wait}<span
                class="wait"
                id="hud-wait-{row.id}-t{mg.tier}">{wait}</span
              >{/if}</button
          >
        </div>
      {/each}
    {/if}
  {/each}
{/snippet}

{#snippet locked(list: LockedRow[])}
  {#each list as row (row.id)}
    <div class="hud-locked">{row.text}</div>
  {/each}
{/snippet}

<aside class="hud-shop" class:open aria-label={t("ui.shop")}>
  <SaveStatus {hud} />
  <div class="hud-tabs" role="tablist" tabindex="-1" onkeydown={onTabKey}>
    {#each TABS as id (id)}
      <button
        role="tab"
        id="hud-tab-{id}"
        tabindex={focusTab === id ? 0 : -1}
        aria-selected={tab === id && (open || !hud.mobile)}
        class:guide-target={id === "machines" &&
          guideMachine !== null &&
          (tab !== "machines" || (hud.mobile && !open))}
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
        {@const ls = v.layerSettings}
        {@const slotWait = ls.buySlot && !ls.buySlot.affordable ? ls.buySlot.wait : undefined}
        <!-- 置く層の設定（50m から）：オーバークロック（無料で入り切り）とモジュールの枠（買って、はめるのは無料）。
             はじめは閉じて一行の要約だけ（機械の行を上に出す）。開き具合はこの端末に覚える -->
        <details
          class="hud-layer-set"
          aria-label={ls.label}
          data-layer-settings={ls.layer}
          open={hud.layerSettingsOpen}
          ontoggle={(e) => hud.setLayerSettingsOpen((e.currentTarget as HTMLDetailsElement).open)}
        >
          <summary><span class="ttl">{ls.label}</span><span class="sum">{ls.summary}</span></summary>
          <div class="oc">
            <button
              class="switch"
              aria-pressed={ls.overclock.on}
              aria-describedby="hud-oc-desc"
              data-overclock
              onclick={() => hud.act((g) => g.setOverclock(ls.layer, !ls.overclock.on))}
              ><span class="knob" aria-hidden="true"></span>{t("ui.layer.overclock")}</button
            >
            <div class="info">
              <div class="desc" id="hud-oc-desc">{t("ui.layer.overclock.desc")}</div>
              {#if ls.overclock.effect}
                <div class="effect {ls.overclock.effect.tone}" data-effect>{ls.overclock.effect.text}</div>
              {/if}
            </div>
          </div>
          <div class="mods">
            <span class="label">{t("ui.layer.modules")}</span>
            <!-- 選ぶ前に読めるように、説明はいつも見せる（各ボタンはその行を説明として指す） -->
            <ul class="legend">
              {#each ls.modules as md (md.kind)}
                <li id="hud-mod-{md.kind}" data-module-desc={md.kind}>
                  <span class="nm">{md.name}</span>{md.desc}
                </li>
              {/each}
            </ul>
            {#each ls.slots as slot (slot.index)}
              <div class="slot" role="group" aria-label={slot.label} data-slot={slot.index}>
                {#each slot.choices as ch (ch.kind ?? "none")}
                  <button
                    class="choice"
                    aria-pressed={ch.selected}
                    aria-describedby={ch.kind ? `hud-mod-${ch.kind}` : undefined}
                    data-module={ch.kind ?? "none"}
                    onclick={() => hud.act((g) => g.setModule(ls.layer, slot.index, ch.kind))}
                    ><span class="nm">{ch.name}</span>{#if ch.effect}<span class="effect {ch.effect.tone}"
                        >{ch.effect.text}</span
                      >{/if}</button
                  >
                {/each}
              </div>
            {/each}
            {#if ls.buySlot}
              <button
                class="buy-slot"
                disabled={!ls.buySlot.affordable}
                aria-label={ls.buySlot.ariaLabel}
                aria-describedby={slotWait ? "hud-wait-slot" : undefined}
                data-slot-buy
                onclick={() => hud.act((g) => g.buySlot(ls.layer))}
                >{t("ui.layer.slotBuy")}<span class="cost">{ls.buySlot.costText}</span>{#if slotWait}<span
                    class="wait"
                    id="hud-wait-slot">{slotWait}</span
                  >{/if}</button
              >
            {/if}
          </div>
        </details>
      {/if}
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
    {:else if tab === "extras"}
      {#if v.extras}
        <ExtrasPanel {hud} x={v.extras} />
      {/if}
    {:else if tab === "city"}
      {#if v.city}
        <CityPanel {hud} city={v.city} />
      {/if}
    {:else if tab === "achievements"}
      <section class="hud-records" aria-labelledby="hud-records-title">
        <h3 id="hud-records-title">{v.records.title}</h3>
        <dl>
          {#each v.records.rows as r (r.id)}
            <div data-record={r.id}>
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          {/each}
        </dl>
      </section>
      <p class="hud-ach-head">{v.achievements.header}</p>
      <ul class="hud-ach">
        {#each v.achievements.rows as a (a.id)}
          <li class:done={a.done} data-ach={a.id}>
            <div class="top">
              <span class="name">{a.name}</span>
              {#if a.done}
                <span class="mark">{t("ui.ach.done")}</span>
              {:else if a.progress}
                <span class="progress">{a.progress}</span>
              {:else}
                <span class="progress">{t("ui.ach.notYet")}</span>
              {/if}
            </div>
            <div class="desc">{a.desc}</div>
          </li>
        {/each}
      </ul>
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
