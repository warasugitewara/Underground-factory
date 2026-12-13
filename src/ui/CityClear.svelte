<script lang="ts">
  // 工場都市を全部建てたときに一度だけ出す「完成！」（Ruling AW）。止めずに出し、閉じれば消える。
  import { t } from "../content";
  import type { HudModel } from "./hud.svelte";
  import { recordTime } from "./records";

  let { hud }: { hud: HudModel } = $props();
  const at = $derived(hud.cityClear);
</script>

{#if at !== null}
  <div class="hud-welcome hud-city-clear" role="status" data-city-clear>
    <div>
      <div><b>{t("ui.city.clear.title")}</b></div>
      <div class="extra">{t("ui.city.clear.body", { time: recordTime(at) })}</div>
    </div>
    <button class="btn btn-primary" onclick={() => hud.dismissCityClear()}>{t("ui.city.clear.close")}</button>
  </div>
{/if}
