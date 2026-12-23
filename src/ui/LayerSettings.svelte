<script lang="ts">
  // 置く層の設定（50m から）：オーバークロック（無料で入り切り）とモジュールの枠（買って、はめるのは無料）。
  // はじめは閉じて一行の要約だけ（機械の行を上に出す）。開き具合はこの端末に覚える。
  import { t } from "../content";
  import type { HudModel } from "./hud.svelte";
  import type { LayerSettingsView } from "./layer-settings-view";

  let { hud, ls }: { hud: HudModel; ls: LayerSettingsView } = $props();

  const slotWait = $derived(ls.buySlot && !ls.buySlot.affordable ? ls.buySlot.wait : undefined);
</script>

<details
  class="hud-layer-set"
  aria-label={ls.label}
  data-layer-settings={ls.layer}
  bind:open={() => hud.layerSettingsOpen, (open) => hud.setLayerSettingsOpen(open)}
>
  <summary><span class="ttl">{ls.label}</span><span class="sum">{ls.summary}</span></summary>
  <div class="oc">
    <button
      class="switch"
      aria-pressed={ls.overclock.on}
      aria-describedby="hud-oc-desc"
      data-overclock
      onclick={() => hud.act((g) => g.setOverclock(ls.layer, !ls.overclock.on))}
      ><span class="knob" aria-hidden="true"></span>{t("ui.layer.overclock")}</button
    >
    <div class="info">
      <div class="desc" id="hud-oc-desc">{t("ui.layer.overclock.desc")}</div>
      {#if ls.overclock.effect}
        <div class="effect {ls.overclock.effect.tone}" data-effect>{ls.overclock.effect.text}</div>
      {/if}
    </div>
  </div>
  <div class="mods">
    <span class="label">{t("ui.layer.modules")}</span>
    <!-- 選ぶ前に読めるように、説明はいつも見せる（各ボタンはその行を説明として指す） -->
    <ul class="legend">
      {#each ls.modules as md (md.kind)}
        <li id="hud-mod-{md.kind}" data-module-desc={md.kind}>
          <span class="nm">{md.name}</span>{md.desc}
        </li>
      {/each}
    </ul>
    {#each ls.slots as slot (slot.index)}
      <div class="slot" role="group" aria-label={slot.label} data-slot={slot.index}>
        {#each slot.choices as ch (ch.kind ?? "none")}
          <button
            class="choice"
            aria-pressed={ch.selected}
            aria-describedby={ch.kind ? `hud-mod-${ch.kind}` : undefined}
            data-module={ch.kind ?? "none"}
            onclick={() => hud.act((g) => g.setModule(ls.layer, slot.index, ch.kind))}
            ><span class="nm">{ch.name}</span>{#if ch.effect}<span class="effect {ch.effect.tone}"
                >{ch.effect.text}</span
              >{/if}</button
          >
        {/each}
      </div>
    {/each}
    {#if ls.buySlot}
      <button
        class="buy-slot"
        disabled={!ls.buySlot.affordable}
        aria-label={ls.buySlot.ariaLabel}
        aria-describedby={slotWait ? "hud-wait-slot" : undefined}
        data-slot-buy
        onclick={() => hud.act((g) => g.buySlot(ls.layer))}
        >{t("ui.layer.slotBuy")}<span class="cost">{ls.buySlot.costText}</span>{#if slotWait}<span
            class="wait"
            id="hud-wait-slot">{slotWait}</span
          >{/if}</button
      >
    {/if}
  </div>
</details>
