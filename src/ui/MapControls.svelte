<script lang="ts">
  import { t } from "../content";
  import DayClock from "./DayClock.svelte";
  import Minimap from "./Minimap.svelte";
  import { ZOOM_STEP, type HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
</script>

<nav class="hud-mapctl" aria-label={t("ui.map")}>
  <DayClock clock={hud.view.clock} />
  <button class="ctl" aria-label={t("ui.zoomIn")} title={t("ui.zoomIn.title")} onclick={() => hud.map.zoomBy(ZOOM_STEP)}
    >+</button
  >
  <button
    class="ctl"
    aria-label={t("ui.zoomOut")}
    title={t("ui.zoomOut.title")}
    onclick={() => hud.map.zoomBy(1 / ZOOM_STEP)}>−</button
  >
  <Minimap {hud} />
  <button
    class="ctl numbers"
    aria-pressed={hud.showNumbers}
    title={t("ui.map.numbers.title")}
    onclick={() => hud.setShowNumbers(!hud.showNumbers)}>{t("ui.map.numbers")}</button
  >
  <button
    class="ctl frontier"
    aria-label={t("ui.goToSite")}
    title={t("ui.goToSite")}
    onclick={() => hud.map.jumpToFrontier()}
  >
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
      <path
        d="M10 3 V16 M5 11 l5 5 l5 -5"
        stroke="#f2a33a"
        stroke-width="2.5"
        fill="none"
        stroke-linecap="round"
        stroke-linejoin="round"
      ></path>
    </svg>
  </button>
</nav>
