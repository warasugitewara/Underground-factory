<script lang="ts">
  import "./hud.css";
  import { t } from "../content";
  import CatWidget from "./CatWidget.svelte";
  import EffectChips from "./EffectChips.svelte";
  import MapControls from "./MapControls.svelte";
  import ResourceBar from "./ResourceBar.svelte";
  import ShopPanel from "./ShopPanel.svelte";
  import WelcomeBack from "./WelcomeBack.svelte";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
</script>

<div class="hud" aria-label={t("ui.hud")} role="region">
  <ResourceBar {hud} />
  <EffectChips {hud} />
  <div class="hud-top-center">
    <WelcomeBack {hud} />
    <div class="hud-toasts" aria-live="polite">
      {#each hud.toasts as toast (toast.id)}
        <div class="hud-toast">{toast.text}</div>
      {/each}
    </div>
  </div>
  <MapControls {hud} />
  <ShopPanel {hud} />
  <CatWidget {hud} />
</div>
