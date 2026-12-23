<script lang="ts">
  // ショップの買う行（機械・効果・猫の強化・機械のレベル・設計図）。機械の行には、まとめる行が続くことがある。
  import { t } from "../content";
  import type { ShopRow } from "./hud-view";
  import type { HudModel } from "./hud.svelte";
  import type { MachineRow, MergeRow } from "./shop-rows";

  type Row = ShopRow & Pick<MachineRow, "saved">;
  type Priced = Pick<Row, "costText" | "affordable" | "amountText" | "wait">;

  let {
    hud,
    rows,
    buy,
    merge,
    countLabel,
    target,
  }: {
    hud: HudModel;
    rows: Row[];
    buy: (row: Row) => void;
    /** まとめる行を押したとき（機械だけ）。 */
    merge?: (row: Row, mg: MergeRow) => void;
    /** 持っている数・レベルの書き方。 */
    countLabel?: (n: number) => string;
    /** 案内が指している行（そっと光らせる）。 */
    target?: string | null;
  } = $props();
</script>

{#snippet gains(r: Pick<Row, "effect" | "saved">, shown: boolean)}
  {#if r.effect && shown}
    <div class="effect {r.effect.tone}" data-effect>{r.effect.text}</div>
  {/if}
  {#if r.saved && shown}
    <div class="effect {r.saved.tone}" data-saved>{r.saved.text}</div>
  {/if}
{/snippet}

<!-- 値段のボタン。買えないときは「あと12秒」を添えて、読み上げの説明にもする -->
{#snippet price(p: Priced, id: string, label: string, onclick: () => void)}
  {const wait = $derived(!p.affordable ? p.wait : undefined)}
  <button
    class="price"
    disabled={!p.affordable}
    aria-label={label}
    aria-describedby={wait ? `hud-wait-${id}` : undefined}
    {onclick}
    >{#if p.amountText}<span class="n">{p.amountText}</span>{/if}{p.costText}{#if wait}<span
        class="wait"
        id="hud-wait-{id}">{wait}</span
      >{/if}</button
  >
{/snippet}

{#each rows as row (row.id)}
  {const away = $derived(row.home !== undefined && !row.home.here)}
  <div class={["hud-row", { "guide-target": target === row.id, away }]} data-machine={row.id}>
    <div class="info">
      <div class="name">
        {row.name}{#if row.count !== undefined && countLabel}<span class="count"
            >{countLabel(row.count)}</span
          >{/if}
      </div>
      <div class="desc">{row.desc}</div>
      {#if row.home}
        <div class={["where", { only: away }]}>{row.home.why}</div>
      {:else if row.placement === "surface" || row.placement === "frontier"}
        <div class="where">{t(`ui.placement.${row.placement}`)}</div>
      {/if}
      {@render gains(row, !away)}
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
      {const label = $derived(
        row.amountText
          ? t("ui.buyForN", { name: row.name, n: row.buyCount ?? 1, cost: row.costText })
          : t("ui.buyFor", { name: row.name, cost: row.costText }),
      )}
      {@render price(row, row.id, label, () => buy(row))}
    {/if}
  </div>
  {#if row.merges && !away}
    <!-- 同じ種類の機械が10台以上：改良型・上位型にまとめる（台数分はそのまま、生産が増えて電力が減る） -->
    {#each row.merges as mg (mg.tier)}
      <div class="hud-row hud-merge" data-merge="{row.id}:{mg.tier}">
        <div class="info">
          <div class="label">{mg.label}</div>
          {@render gains(mg, true)}
        </div>
        {@render price(mg, `${row.id}-t${mg.tier}`, mg.ariaLabel, () => merge?.(row, mg))}
      </div>
    {/each}
  {/if}
{/each}
