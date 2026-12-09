<script lang="ts">
  import "./hud.css";
  import { t } from "../content";
  import CatWidget from "./CatWidget.svelte";
  import EffectChips from "./EffectChips.svelte";
  import MachineInfo from "./MachineInfo.svelte";
  import MapControls from "./MapControls.svelte";
  import ResourceBar from "./ResourceBar.svelte";
  import ShopPanel from "./ShopPanel.svelte";
  import WelcomeBack from "./WelcomeBack.svelte";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();
</script>

<div class="hud" aria-label={t("ui.hud")} role="region">
  <div class="hud-topleft">
    <ResourceBar {hud} />
    <EffectChips {hud} />
    <!-- おかえり・お知らせはチップの下、上部中央に積む（重ならない） -->
    <div class="hud-top-center">
      <WelcomeBack {hud} />
      <div class="hud-toasts" aria-live="polite">
        {#each hud.toasts as toast (toast.id)}
          <div class="hud-toast">{toast.text}</div>
        {/each}
      </div>
    </div>
  </div>
  <MapControls {hud} />
  <ShopPanel {hud} />
  <CatWidget {hud} />
  <MachineInfo {hud} />
</div>
