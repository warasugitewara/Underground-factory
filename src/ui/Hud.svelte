<script lang="ts">
  import "./hud.css";
  import { t } from "../content";
  import CatWidget from "./CatWidget.svelte";
  import CityClear from "./CityClear.svelte";
  import EffectChips from "./EffectChips.svelte";
  import Guide from "./Guide.svelte";
  import HouseRoom from "./HouseRoom.svelte";
  import MachineInfo from "./MachineInfo.svelte";
  import MapControls from "./MapControls.svelte";
  import ResetDialogs from "./ResetDialogs.svelte";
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
    <!-- はじめての案内：資源とチップの下（掘削面・お知らせ・猫・説明カードと重ならない） -->
    <Guide {hud} />
    <!-- おかえりはチップの下、上部中央 -->
    <div class="hud-top-center">
      <WelcomeBack {hud} />
      <CityClear {hud} />
    </div>
  </div>
  <!-- お知らせは左下（猫の上）に積む：広間の真ん中と機械の説明カードを避ける -->
  <div class="hud-toasts" aria-live="polite">
    {#each hud.toasts as toast (toast.id)}
      <div class="hud-toast">
        {toast.text}{#if toast.detail}<span class="detail">{toast.detail}</span>{/if}
      </div>
    {/each}
  </div>
  <MapControls {hud} />
  <ShopPanel {hud} />
  <CatWidget {hud} />
  <MachineInfo {hud} />
  <ResetDialogs {hud} />
  <HouseRoom {hud} />
</div>
