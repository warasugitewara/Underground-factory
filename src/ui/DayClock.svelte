<script lang="ts">
  // 地上の日付と時刻（24 分で一日）。上の帯に入れると帯が1段増えて地図がずれるので、地図の操作の列の上に浮かせる。
  // 日付が変わったら、日付を少しのあいだ光らせる（開いたときは光らせない）
  import { t } from "../content";
  import { formatCount } from "../core/numbers";
  import type { HudView } from "./hud-view";

  let { clock }: { clock: HudView["clock"] } = $props();

  const DAY_FLASH_MS = 2400;
  let shownDay = 0;
  let fresh = $state(false);
  let freshTimer: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const day = clock.day;
    if (shownDay !== 0 && day !== shownDay) {
      fresh = true;
      clearTimeout(freshTimer);
      freshTimer = setTimeout(() => (fresh = false), DAY_FLASH_MS);
    }
    shownDay = day;
  });
  $effect(() => () => clearTimeout(freshTimer));
</script>

<div class={["clock", clock.period, { fresh }]} title={t("ui.clock.title")} data-testid="clock">
  <span class="label">{t(`ui.clock.period.${clock.period}`)} {t("ui.clock.day", { n: formatCount(clock.day) })}</span>
  <b class="clock-value">{clock.time}</b>
</div>
