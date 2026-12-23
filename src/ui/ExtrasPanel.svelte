<script lang="ts">
  // ショップの「地底」タブ：地底のワーム（C6）・工房と部品（I6）・季節の鉱石（C13）。
  // 中身は extras-view.ts が作る（ここは並べて、押したら Game を呼ぶだけ）。
  import { t } from "../content";
  import type { ExtrasView } from "./extras-view";
  import type { HudModel } from "./hud.svelte";

  let { hud, x }: { hud: HudModel; x: ExtrasView } = $props();
</script>

<!-- 地底のワーム -->
<section class="hud-layer-set hud-extras" aria-labelledby="hud-x-worm" data-extras="worm">
  <h3 id="hud-x-worm">{t("ui.extras.worm.title")}</h3>
  <div class="desc">{x.worm.desc}</div>
  {#if x.worm.locked}
    <p class="hud-note">{x.worm.locked}</p>
  {:else if x.worm.open}
    <button
      class="buy"
      disabled={!x.worm.open.affordable}
      data-worm-nest
      onclick={() => hud.act((g) => g.openWormNest())}>{x.worm.open.text}</button
    >
  {:else}
    <div class="oc">
      <button
        class="switch"
        aria-pressed={x.worm.calling}
        data-worm-calling
        onclick={() => hud.act((g) => g.setWormCalling(!x.worm.calling))}
        ><span class="knob" aria-hidden="true"></span>{t("ui.extras.worm.calling")}</button
      >
      <div class="desc">{x.worm.count}</div>
    </div>
    {#each x.worm.list as w (w.id)}
      <button class={["pop", { golden: w.golden }]} data-worm={w.id} onclick={() => hud.act((g) => g.popWorm(w.id))}
        >{#if w.golden}<span class="tag">{t("ui.extras.worm.golden")}</span>{/if}{w.text}</button
      >
    {/each}
    {#if x.worm.popAll}
      <button class="buy" data-worm-pop-all onclick={() => hud.act((g) => g.popAllWorms())}
        >{x.worm.popAll}</button
      >
    {/if}
  {/if}
</section>

<!-- 工房と部品 -->
<section class="hud-layer-set hud-extras" aria-labelledby="hud-x-craft" data-extras="craft">
  <h3 id="hud-x-craft">{t("ui.extras.craft.title")}</h3>
  <div class="desc">{x.craft.desc}</div>
  {#if x.craft.locked}
    <p class="hud-note">{x.craft.locked}</p>
  {:else}
    <div class="oc">
      {#if x.craft.level}
        <div class="level">{x.craft.level}</div>
      {/if}
      {#if x.craft.build}
        <button
          class="buy"
          disabled={!x.craft.build.affordable}
          data-workshop
          onclick={() => hud.act((g) => g.buyWorkshop())}
          >{x.craft.build.text}{#if x.craft.build.wait && !x.craft.build.affordable}<span class="wait"
              >{x.craft.build.wait}</span
            >{/if}</button
        >
      {:else}
        <span class="desc">{t("ui.extras.craft.max")}</span>
      {/if}
    </div>
    {#each x.craft.parts as p (p.id)}
      <div class="part" data-part={p.id}>
        <button
          class="switch"
          aria-pressed={p.on}
          aria-label="{p.name} {t('ui.extras.craft.make')}"
          onclick={() => hud.act((g) => g.setCraft(p.id, !p.on))}
          ><span class="knob" aria-hidden="true"></span>{p.name}</button
        >
        <div class="info">
          <div class="desc">{p.desc}</div>
          <div class="desc">{p.stock}</div>
          {#if p.note}<div class="effect down">{p.note}</div>{/if}
        </div>
      </div>
    {/each}
    {#if x.craft.cost}
      <div class="effect down">{x.craft.cost}</div>
    {/if}
    {#if x.craft.upgrades.length > 0 || x.craft.upgradesOwned > 0}
      <h3>{t("ui.extras.craft.upgrades")}</h3>
    {/if}
    {#each x.craft.upgrades as u (u.id)}
      <div class="hud-row" data-part-upgrade={u.id}>
        <div class="info">
          <div class="name">{u.name}</div>
          <div class="desc">{u.desc}</div>
          {#if u.effect}<div class="effect {u.effect.tone}" data-effect>{u.effect.text}</div>{/if}
        </div>
        <button
          class="price"
          disabled={!u.affordable}
          aria-label={t("ui.buyFor", { name: u.name, cost: u.costText })}
          onclick={() => hud.act((g) => g.buyPartUpgrade(u.id))}>{u.costText}</button
        >
      </div>
    {/each}
    {#if x.craft.upgradesOwned > 0}
      <p class="hud-note">{t("ui.upgrades.owned", { n: x.craft.upgradesOwned })}</p>
    {/if}
  {/if}
</section>

<!-- 季節の鉱石 -->
<section class="hud-layer-set hud-extras" aria-labelledby="hud-x-season" data-extras="season">
  <h3 id="hud-x-season">{t("ui.extras.season.title")}</h3>
  <div class="desc">{x.season.desc}</div>
  {#if x.season.locked}
    <p class="hud-note">{x.season.locked}</p>
  {/if}
  {#if x.season.now}<div class="level">{x.season.now}</div>{/if}
  {#if x.season.progress}<div class="desc">{x.season.progress}</div>{/if}
  <div class="desc">{x.season.bonus}</div>
  <ul class="seasons">
    {#each x.season.seasons as se (se.id)}
      <li class={{ now: se.id === x.season.active }} data-season={se.id}>
        <span class="nm">{se.name} {se.found}/{se.ores.length}</span>
        {#each se.ores as o (o.id)}
          <span class={["ore", { found: o.found }]}>{o.found ? o.name : "？？？"}</span>
        {/each}
      </li>
    {/each}
  </ul>
</section>

<style>
  .hud-extras h3 {
    margin: 0;
  }
  .hud-extras .buy {
    min-height: 36px;
    padding: 0 10px;
    background: var(--amber-bg);
    color: var(--amber-soft);
    border: 1px solid var(--amber);
    border-radius: 6px;
    font-size: 12px;
  }
  .hud-extras .buy:disabled {
    background: transparent;
    border: 1px dashed #5a4a38;
    color: var(--sub);
  }
  .hud-extras .wait {
    display: block;
    font-size: 10px;
  }
  .hud-extras .level {
    font-weight: 700;
    flex: 1;
  }
  .hud-extras .pop {
    min-height: 32px;
    text-align: left;
    padding: 0 10px;
    background: var(--row);
    border: 1px solid var(--line);
    border-radius: 6px;
    color: inherit;
    font-size: 12px;
  }
  .hud-extras .pop.golden {
    border-color: var(--amber);
    color: var(--amber-soft);
  }
  .hud-extras .pop .tag {
    margin-right: 6px;
    font-weight: 700;
  }
  .hud-extras .part {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .hud-extras .part .info {
    flex: 1;
    min-width: 0;
  }
  .hud-extras .seasons {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .hud-extras .seasons li {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 6px;
    font-size: 11px;
    color: var(--sub);
  }
  .hud-extras .seasons li.now .nm {
    color: var(--amber-soft);
  }
  .hud-extras .seasons .nm {
    font-weight: 700;
    width: 100%;
  }
  .hud-extras .seasons .ore.found {
    color: var(--teal-soft);
  }
</style>
