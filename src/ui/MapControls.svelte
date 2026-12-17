<script lang="ts">
  import { t } from "../content";
  import { LAYER_H, SURFACE_H, depthToY, worldFrame, yToDepth } from "../render/world";
  import { formatCount, type HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  const ZOOM_STEP = 1.25;
  const c = $derived(hud.game.content);

  const v = $derived(hud.view);
  // view は 10Hz で作り直されるので、それに合わせて世界の高さも測り直す（深さだけで決まる。機械は読まない）
  const worldH = $derived.by(() => {
    void v;
    return worldFrame(hud.game.state, c).height;
  });
  const unlocked = $derived(new Set(v.layers.map((l) => l.id)));
  const pct = (y: number) => `${Math.max(0, Math.min(100, (y / worldH) * 100))}%`;

  const bands = $derived(
    c.layers.map((l, i) => {
      const top = SURFACE_H + i * LAYER_H;
      const h = i === c.layers.length - 1 ? worldH - top : LAYER_H;
      return {
        id: l.id,
        top: pct(top),
        height: pct(h),
        color: unlocked.has(l.id) ? `#${l.color.toString(16).padStart(6, "0")}` : "#0e0c0a",
      };
    }),
  );
  const frame = $derived.by(() => {
    const cam = hud.camera ?? {
      y: hud.map.camera().y,
      zoom: hud.map.camera().zoom,
      viewH: globalThis.innerHeight ?? 800,
    };
    const h = cam.viewH / cam.zoom;
    return { top: pct(cam.y - h / 2), height: pct(h) };
  });
  const frontier = $derived(pct(depthToY(v.depth, c)));
  const fever = $derived.by(() => {
    const spot = v.feverSpot;
    if (!spot) return null;
    const i = c.layers.findIndex((l) => l.id === spot.layer);
    if (i < 0) return null;
    return pct(SURFACE_H + (i + spot.v) * LAYER_H);
  });

  // 地上の日付と時刻（24 分で一日）。上の帯に入れると帯が1段増えて地図がずれるので、地図の操作の列の上に浮かせる。
  // 日付が変わったら、日付を少しのあいだ光らせる（開いたときは光らせない）
  const DAY_FLASH_MS = 2400;
  let shownDay = 0;
  let fresh = $state(false);
  let freshTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const day = v.clock.day;
    if (shownDay !== 0 && day !== shownDay) {
      fresh = true;
      clearTimeout(freshTimer);
      freshTimer = setTimeout(() => (fresh = false), DAY_FLASH_MS);
    }
    shownDay = day;
  });
  $effect(() => () => clearTimeout(freshTimer));

  function jump(e: MouseEvent) {
    // キーボードで押したとき（座標なし）は採掘場へ
    if (e.detail === 0) {
      hud.map.jumpToFrontier();
      return;
    }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const f = (e.clientY - r.top) / r.height;
    hud.map.jumpToDepth(yToDepth(Math.max(0, Math.min(1, f)) * worldH, c));
  }
</script>

<nav class="hud-mapctl" aria-label={t("ui.map")}>
  <div class="clock {v.clock.period}" class:fresh title={t("ui.clock.title")} data-testid="clock">
    <span class="label">{t(`ui.clock.period.${v.clock.period}`)} {t("ui.clock.day", { n: formatCount(v.clock.day) })}</span>
    <b class="clock-value">{v.clock.time}</b>
  </div>
  <button class="ctl" aria-label={t("ui.zoomIn")} title={t("ui.zoomIn.title")} onclick={() => hud.map.zoomBy(ZOOM_STEP)}
    >+</button
  >
  <button
    class="ctl"
    aria-label={t("ui.zoomOut")}
    title={t("ui.zoomOut.title")}
    onclick={() => hud.map.zoomBy(1 / ZOOM_STEP)}>−</button
  >
  <button class="hud-minimap" aria-label={t("ui.minimap")} title={t("ui.minimap")} onclick={jump}>
    <span class="band" style:top="0" style:height={pct(SURFACE_H)} style:background="#2a3a4a"></span>
    {#each bands as b (b.id)}
      <span class="band" style:top={b.top} style:height={b.height} style:background={b.color}></span>
    {/each}
    <span class="front" style:top={frontier}></span>
    <span class="frame" style:top={frame.top} style:height={frame.height}></span>
    {#if fever}
      <span class="fever-mark" style:top={fever}></span>
    {/if}
  </button>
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
