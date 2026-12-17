<script lang="ts">
  import { toRgba } from "../art/build";
  import { getSprite } from "../art/registry";
  import type { CatPose } from "../art/sprites/cat";
  import { catSpriteName } from "../art/sprites/cat-look";
  import { houseNews } from "../core/house";
  import { BALANCE, t } from "../content";
  import { formatDuration } from "../core/numbers";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  const EAT_MS = 3_000;
  let open = $state(false);
  let canvas: HTMLCanvasElement | undefined = $state();

  const v = $derived(hud.view);
  const eating = $derived(!v.canFeed && BALANCE.catFeedCooldownMs - v.feedCooldownMs < EAT_MS);
  // 家に入れることをまだ知らせる（まだ入っていない、家具が買えるようになってから入っていない）
  const news = $derived.by(() => {
    void hud.view;
    return houseNews(hud.game.state);
  });
  const pose: CatPose = $derived(eating ? "eat" : v.catHappy ? "walk" : "sleep");
  // 家の中で選んだ毛色と首輪の猫（いつもの見た目なら今までの絵）。ゲームの状態は $state ではないので、
  // view（10Hz・押したとき）に合わせて読み直す（でないと姿勢が変わるまで前の毛色のままになる）
  const spriteName = $derived.by(() => {
    void hud.view;
    const { coat, collar } = hud.game.state.house;
    return catSpriteName(pose, coat, collar);
  });
  const frame = $derived.by(() => {
    const def = getSprite(spriteName);
    if (def.fps <= 0 || def.frames.length < 2) return 0;
    return Math.floor((hud.now / 1000) * Math.min(def.fps, 3)) % def.frames.length;
  });
  const moodPct = $derived(Math.max(0, Math.min(100, v.mood)));
  const pointPct = $derived(Math.round(v.catPointProgress * 100));
  const showCare = $derived(!hud.mobile || open);
  /** 案内が「餌をあげる」を指している。 */
  const guideFeed = $derived(v.guide?.target.kind === "feed");

  $effect(() => {
    if (!canvas) return;
    const def = getSprite(spriteName);
    canvas.width = def.w;
    canvas.height = def.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(toRgba(def, frame)), def.w, def.h), 0, 0);
  });
</script>

<section class="hud-cat" class:open aria-label={t("ui.cat.label")}>
  {#if hud.mobile}
    <button
      class="face"
      class:news={news && !open}
      class:guide-target={guideFeed && !open}
      aria-label={t("ui.cat.open")}
      aria-expanded={open}
      onclick={() => (open = !open)}
    >
      <canvas bind:this={canvas} aria-hidden="true"></canvas>
    </button>
  {:else}
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
  {/if}
  {#if showCare}
    <div class="care">
      <div class="mood" class:sad={!v.catHappy}>
        <span>{t("ui.cat.label")}　{v.catHappy ? t("ui.cat.happy") : t("ui.cat.sad")}</span>
        <div
          class="meter"
          role="meter"
          aria-label={t("ui.catMood")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(moodPct)}
        >
          <i style:width="{moodPct}%"></i>
        </div>
        <div
          class="meter point"
          role="meter"
          aria-label={t("ui.cat.pointMeter")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pointPct}
        >
          <i style:width="{pointPct}%"></i>
        </div>
        <span class="next">{t("ui.cat.nextPoint", { n: v.feedsToNextPoint })}</span>
      </div>
      <button class="feed" class:guide-target={guideFeed && v.canFeed} disabled={!v.canFeed} onclick={() => hud.act((g) => g.feedCat())}>
        {v.canFeed
          ? t("ui.feedCat")
          : t("ui.feedCooldown", { time: formatDuration(v.feedCooldownMs) })}
      </button>
      <button class="house" class:news data-house-enter onclick={() => hud.openHouse()}
        >{t("ui.house.enter")}{#if news}<span class="dot" role="img" aria-label={t("ui.house.new")}
          ></span>{/if}</button
      >
    </div>
  {/if}
</section>
