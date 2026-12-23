<script lang="ts">
  // ショップの「実績」タブ：これまでの記録と、実績の一覧（まだのものも、取り方を見せる）。
  import { t } from "../content";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  const v = $derived(hud.view);
</script>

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
    <li class={{ done: a.done }} data-ach={a.id}>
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
