<script lang="ts">
  // ショップの「都市」タブ：工場都市（Ruling AW）。5段階の建物にお金を注ぎ込む。
  // 中身は city-view.ts が作る（ここは並べて、押したら Game を呼ぶだけ）。
  import { t } from "../content";
  import type { CityView } from "./city-view";
  import type { HudModel } from "./hud.svelte";

  let { hud, city }: { hud: HudModel; city: CityView } = $props();
</script>

<section class="hud-layer-set hud-city" aria-labelledby="hud-city-title" data-city>
  <h3 id="hud-city-title">{city.title}</h3>
  <div class="desc">{city.desc}</div>
  {#if city.record}
    <p class="hud-note" data-city-record>{city.record}</p>
  {/if}
  <ol class="stages">
    {#each city.stages as st (st.n)}
      <li class="stage {st.state}" data-city-stage={st.n} data-state={st.state}>
        <div class="head">
          <span class="name">{st.name}</span>
          {#if st.state === "done"}
            <span class="done">{t("ui.city.done")}</span>
          {/if}
        </div>
        <div class="desc">{st.desc}</div>
        {#if st.progress}
          <div
            class="bar"
            role="progressbar"
            aria-label={st.name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.floor(st.progress.ratio * 100)}
          >
            <span style:width="{(st.progress.ratio * 100).toFixed(2)}%"></span>
          </div>
          <div class="progress" data-city-progress>{st.progress.text}</div>
        {:else if st.state === "locked"}
          <div class="desc">{t("ui.city.locked")}</div>
        {/if}
      </li>
    {/each}
  </ol>
  {#if city.pour}
    <div class="pour" role="group" aria-label={city.pourTitle}>
      <span class="ttl">{city.pourTitle}</span>
      {#each city.pour as b (b.id)}
        <button
          class="buy"
          disabled={!b.enabled}
          data-city-pour={b.id}
          onclick={() => hud.act((g) => g.pourCity(b.amount))}
          >{b.label}<span class="amt">{b.amountText}</span></button
        >
      {/each}
    </div>
  {/if}
</section>

<style>
  .hud-city h3 {
    margin: 0;
  }
  .hud-city .stages {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .hud-city .stage {
    padding: 6px 8px;
    background: var(--row);
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .hud-city .stage.building {
    border-color: var(--amber);
  }
  .hud-city .stage.locked {
    opacity: 0.6;
  }
  .hud-city .head {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .hud-city .name {
    flex: 1;
    font-weight: 700;
  }
  .hud-city .done {
    color: var(--teal-soft);
    font-weight: 700;
  }
  .hud-city .bar {
    margin-top: 4px;
    height: 8px;
    border-radius: 4px;
    background: var(--ground-a);
    border: 1px solid var(--line);
    overflow: hidden;
  }
  .hud-city .bar span {
    display: block;
    height: 100%;
    background: var(--amber);
  }
  .hud-city .progress {
    margin-top: 2px;
    font-family: var(--num);
    font-size: 11px;
    color: var(--amber-soft);
  }
  .hud-city .pour {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .hud-city .pour .ttl {
    flex-basis: 100%;
    font-weight: 700;
    color: var(--sub);
  }
  .hud-city .buy {
    flex: 1 1 0;
    min-width: 72px;
    min-height: 44px;
    padding: 2px 8px;
    background: var(--amber-bg);
    color: var(--amber-soft);
    border: 1px solid var(--amber);
    border-radius: 6px;
    font-size: 12px;
    font-weight: 700;
  }
  .hud-city .buy .amt {
    display: block;
    font-family: var(--num);
    font-weight: 400;
    font-size: 10px;
  }
  .hud-city .buy:disabled {
    background: transparent;
    border: 1px dashed #5a4a38;
    color: var(--sub);
  }
</style>
