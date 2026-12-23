<script lang="ts">
  // ショップの「転生」タブ：移転でもらえる設計図と、設計図で買う強化。
  import { t } from "../content";
  import { formatCount } from "../core/numbers";
  import LockedRows from "./LockedRows.svelte";
  import ShopRows from "./ShopRows.svelte";
  import type { HudModel } from "./hud.svelte";

  let {
    hud,
    onrelocate,
  }: {
    hud: HudModel;
    /** 「新しい鉱山へ移転」を押したとき（確認を出す）。 */
    onrelocate: () => void;
  } = $props();

  const v = $derived(hud.view);
</script>

<div class="hud-big">{t("ui.bp.pending", { n: formatCount(v.blueprints.pending) })}</div>
<p class="hud-note">
  {t("ui.bp.have", {
    unspent: formatCount(v.blueprints.unspent),
    total: formatCount(v.blueprints.total),
  })}
</p>
<p class="hud-note">{v.blueprints.pending > 0 ? t("ui.bp.desc") : t("ui.bp.none")}</p>
<button class="btn btn-primary" disabled={v.blueprints.pending <= 0} onclick={onrelocate}
  >{t("ui.relocate")}</button
>
<h3>{t("ui.bp.upgrades")}</h3>
<ShopRows {hud} rows={v.bpUpgrades} buy={(row) => hud.act((g) => g.buyBlueprintUpgrade(row.id))} />
<LockedRows rows={v.bpUpgradesLocked} />
