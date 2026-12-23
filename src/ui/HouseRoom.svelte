<script lang="ts">
  // 家の中（猫小屋の中）の画面：部屋の絵と、家具（買う・置く・しまう）と猫の見た目（毛色・首輪）。
  // 中身は house-view.ts、部屋の絵は house-room.ts が作る（ここは並べて、押したら Game を呼ぶだけ）。
  import { t } from "../content";
  import { HOUSE } from "../content/house";
  import { buildHouseView } from "./house-view";
  import { compose, ROOM_H, ROOM_W, roomPieces } from "./house-room";
  import type { HudModel } from "./hud.svelte";

  let { hud }: { hud: HudModel } = $props();

  let tab: "furniture" | "cat" = $state("furniture");
  let canvas: HTMLCanvasElement | undefined = $state();

  // hud.view は 10Hz で作り直されるので、それに合わせて読み直す
  const hv = $derived.by(() => {
    void hud.view;
    return buildHouseView(hud.game.state, hud.game.content);
  });
  /** 猫の見た目で選ぶもの（毛色・首輪）。 */
  const looks = $derived([
    { kind: "coat", label: t("ui.house.coat"), list: hv.coats },
    { kind: "collar", label: t("ui.house.collar"), list: hv.collars },
  ] as const);

  $effect(() => {
    if (!canvas || !hud.houseOpen) return;
    void hud.view;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const px = compose(roomPieces(hud.game.state, hud.game.content, hud.now / 1000));
    ctx.putImageData(new ImageData(px, ROOM_W, ROOM_H), 0, 0);
  });

  function focusFirst(node: HTMLElement): void {
    node.querySelector<HTMLButtonElement>(".close")?.focus();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "Escape") hud.closeHouse();
  }

  // 名前が「？？？」の家具を買っても、お知らせには本当の名前を出す（買えば一覧でも見える）
  function buy(id: string) {
    if (hud.act((g) => g.buyFurniture(id))) {
      hud.toast(t("ui.house.bought", { name: t(`furniture.${id}.name`) }));
    }
  }
</script>

{#if hud.houseOpen}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="hud-dialog-backdrop" onkeydown={onKey}>
    <div
      class="hud-dialog hud-house"
      {@attach focusFirst}
      role="dialog"
      aria-modal="true"
      aria-labelledby="hud-house-title"
      data-house
    >
      <div class="top">
        <h2 id="hud-house-title">{t("ui.house.title")}</h2>
        <button class="btn close" onclick={() => hud.closeHouse()}>{t("ui.house.close")}</button>
      </div>
      <!-- canvas に role="img" は付けられない（Svelte の a11y 警告）ので、包む div を絵として読ませる -->
      <div class="room" role="img" aria-label={t("ui.house.room")}>
        <canvas bind:this={canvas} width={ROOM_W} height={ROOM_H} aria-hidden="true"></canvas>
      </div>
      <p class="sum" data-house-owned>{hv.owned}</p>
      <div class="switch" role="group">
        <button
          class="btn"
          aria-pressed={tab === "furniture"}
          onclick={() => (tab = "furniture")}>{t("ui.house.tabFurniture")}</button
        >
        <button class="btn" aria-pressed={tab === "cat"} onclick={() => (tab = "cat")}
          >{t("ui.house.tabCat")}</button
        >
      </div>
      {#if tab === "furniture"}
        {#if hv.locked}
          <p class="locked" data-house-locked>{hv.locked}</p>
        {/if}
        <p class="hint">{t("ui.house.ownedHint", { pct: HOUSE.ownedBonus * 100 })}</p>
        <p class="slots" data-house-slots>{hv.slots}</p>
        <ul class="rows">
          {#each hv.rows as r (r.id)}
            <li class={["row", { hidden: r.hidden }]} data-furniture={r.id}>
              <div class="name">
                <span class="spot">{t(`ui.house.spot.${r.spot}`)}</span>
                {r.name}
              </div>
              <div class="bonus">{r.bonus}</div>
              <div class="act">
                {#if !r.owned}
                  <span class="cost">{r.cost}</span>
                  <button class="btn" disabled={!r.canBuy} onclick={() => buy(r.id)}
                    >{t("ui.house.buy")}</button
                  >
                {:else if r.placed}
                  <span class="state">{t("ui.house.placed")}</span>
                  <button class="btn" onclick={() => hud.act((g) => g.storeFurniture(r.id))}
                    >{t("ui.house.store")}</button
                  >
                {:else}
                  {#if r.full}
                    <span class="state">{t("ui.house.full", { spot: t(`ui.house.spot.${r.spot}`) })}</span>
                  {/if}
                  <button
                    class="btn btn-primary"
                    disabled={!r.canPlace}
                    onclick={() => hud.act((g) => g.placeFurniture(r.id))}
                    >{t("ui.house.place")}</button
                  >
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="hint">{t("ui.house.lookHint")}</p>
        {#each looks as g (g.kind)}
          <fieldset class="looks" data-look={g.kind}>
            <legend>{g.label}</legend>
            {#each g.list as o (o.id)}
              <button
                class="btn"
                aria-pressed={o.selected}
                disabled={!o.unlocked}
                onclick={() => hud.act((gm) => gm.setCatLook(g.kind, o.id))}
              >
                {o.name}{#if !o.unlocked}<span class="lock">{o.lock}</span>{/if}
              </button>
            {/each}
          </fieldset>
        {/each}
      {/if}
    </div>
  </div>
{/if}

<style>
  .hud-house {
    width: min(560px, calc(100vw - 24px));
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  canvas {
    width: 100%;
    aspect-ratio: 192 / 112;
    image-rendering: pixelated;
    display: block;
    border: 1px solid var(--line);
    border-radius: 6px;
  }
  .sum {
    color: var(--amber-soft);
    font-family: var(--num);
  }
  .locked {
    color: var(--amber-soft);
    font-size: 13px;
  }
  .hint,
  .slots {
    color: var(--sub);
    font-size: 12px;
  }
  .switch {
    display: flex;
    gap: 8px;
  }
  .switch .btn[aria-pressed="true"],
  .looks .btn[aria-pressed="true"] {
    background: var(--amber);
    color: var(--ground);
  }
  .rows {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .row {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 2px 8px;
    padding: 6px 8px;
    background: var(--row);
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .row.hidden {
    opacity: 0.6;
  }
  .name {
    font-weight: 700;
  }
  .spot {
    display: inline-block;
    margin-right: 4px;
    padding: 0 4px;
    border: 1px solid var(--line);
    border-radius: 4px;
    font-size: 11px;
    color: var(--sub);
    font-weight: 400;
  }
  .bonus {
    grid-column: 1;
    color: var(--teal-soft);
    font-size: 12px;
  }
  .act {
    grid-column: 2;
    grid-row: 1 / span 2;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .cost,
  .state {
    font-family: var(--num);
    font-size: 12px;
    color: var(--sub);
  }
  .act .btn {
    min-height: 44px;
    min-width: 64px;
  }
  .looks {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
    padding: 6px 8px 8px;
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  .looks legend {
    color: var(--amber);
    padding: 0 4px;
  }
  .looks .btn {
    min-height: 44px;
  }
  .lock {
    display: block;
    font-size: 10px;
  }
</style>
