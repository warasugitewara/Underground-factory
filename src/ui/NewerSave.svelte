<script lang="ts">
  // 新しい版のゲームが書いたセーブがあるときの画面。ゲームは始めず、何も書かない。
  import "./hud.css";
  import { t } from "../content";
  import type { GameState } from "../core/types";
  import { downloadSaveFile } from "../save/transfer";
  import { focusDialog } from "./hud.svelte";

  /** 書き出せる（この版で読める）前のセーブ。無ければ null。 */
  let { exportable }: { exportable: GameState | null } = $props();
</script>

<div class="hud" role="region" aria-label={t("ui.newerSave.title")}>
  <div class="hud-dialog-backdrop">
    <div class="hud-dialog" use:focusDialog role="alertdialog" aria-modal="true" aria-labelledby="hud-newer-title" aria-describedby="hud-newer-msg">
      <h2 id="hud-newer-title">{t("ui.newerSave.title")}</h2>
      <p id="hud-newer-msg" data-testid="newer-save">{t("ui.newerSave")}</p>
      <p class="sub">{t("ui.newerSave.kept")}</p>
      <p class="sub">{exportable ? t("ui.newerSave.exportOld") : t("ui.newerSave.exportNone")}</p>
      <div class="buttons">
        <button class="btn btn-primary" onclick={() => location.reload()}>{t("ui.reload")}</button>
        <button class="btn" disabled={!exportable} onclick={() => exportable && downloadSaveFile(exportable)}
          >{t("ui.export")}</button
        >
      </div>
    </div>
  </div>
</div>
