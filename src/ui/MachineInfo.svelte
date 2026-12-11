<script lang="ts">
  import { t } from "../content";
  import { MAP_INSET_RIGHT, type HudModel } from "./hud.svelte";
  import { machineInfo, placeCard, type Bounds } from "./machine-info";

  let { hud }: { hud: HudModel } = $props();

  /** スマホでは閉じたシートのタブ（下 70px）に掛からないように。 */
  const MOBILE_BOTTOM = 78;
  const EDGE = 8;

  let vw = $state(0);
  let vh = $state(0);
  let cardW = $state(0);
  let cardH = $state(0);

  const target = $derived(hud.machineHover);
  // HUD の表示（10Hz）に合わせて数字も作り直す
  const info = $derived.by(() => {
    void hud.view;
    return target ? machineInfo(hud.game.state, hud.game.content, target) : null;
  });
  const bounds = $derived<Bounds>({
    left: EDGE,
    top: EDGE,
    right: hud.mobile ? vw - EDGE : Math.max(vw / 2, vw - MAP_INSET_RIGHT),
    bottom: hud.mobile ? vh - MOBILE_BOTTOM : vh - EDGE,
  });
  const pos = $derived(
    target ? placeCard(target.screen, { w: cardW, h: cardH }, bounds) : { left: 0, top: 0 },
  );
</script>

<svelte:window bind:innerWidth={vw} bind:innerHeight={vh} />

{#if info}
  <div
    class="hud-machine-info"
    role="tooltip"
    aria-label={t("info.title")}
    data-testid="machine-info"
    bind:offsetWidth={cardW}
    bind:offsetHeight={cardH}
    style:left="{pos.left}px"
    style:top="{pos.top}px"
  >
    <div class="head">
      <b class="name">{info.name}</b>
      {#if info.tier}
        <span class="tier" data-tier>{info.tier}</span>
      {/if}
      <span class="place">{info.place}</span>
    </div>
    <p class="desc">{info.desc}</p>
    <p class="role"><span class="stage">{info.stage}</span>　{info.role}</p>
    <ul>
      <li>{info.count}</li>
      {#each info.lines as line (line.text)}
        <li class:warn={line.tone === "warn"}>{line.text}</li>
      {/each}
    </ul>
    {#if info.bottleneck}
      <p class="bottleneck">{info.bottleneck}</p>
    {/if}
  </div>
{/if}
