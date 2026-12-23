// ショップの「機械」タブの、置く層の設定のまとまり（オーバークロック・モジュールの枠）。純粋（DOM に触らない）。
import { t } from "../content";
import type { Content } from "../content";
import {
  canConfigure,
  MAX_SLOTS,
  MODULE_KINDS,
  nextSlotCost,
  settingOf,
  withModule,
} from "../core/layer-settings";
import { settingGain } from "../core/purchase-gain";
import { ratesFor } from "../core/rates";
import type { GameState, LayerSetting, ModuleKind } from "../core/types";
import { gainEffect, waitText, type RowEffect } from "./gain-text";
import { moneyText, nameOf } from "./text";

/** モジュールの枠の1つの選択肢（null は「空き」：外す）。 */
export interface ModuleChoice {
  kind: ModuleKind | null;
  /** 「速度」「空き」 */
  name: string;
  /** 「電動の機械が速さ×1.25・電力×1.6」（空きには無い）。 */
  desc?: string;
  /** いまはまっている（空きなら、枠が空いている）。 */
  selected: boolean;
  /** これに変えると何が増えるか（いまのものには無い）。 */
  effect?: RowEffect;
}
export interface SlotView {
  index: number;
  /** 「枠1」 */
  label: string;
  /** いまはまっているモジュール（空きなら null）。 */
  module: ModuleKind | null;
  choices: ModuleChoice[];
}
/** 「機械」タブの置く層の設定（オーバークロック・モジュールの枠）。 */
export interface LayerSettingsView {
  layer: string;
  /** 「岩盤の設定」（まとまりの読み上げ）。 */
  label: string;
  /** 閉じているときの一行「オーバークロック 切・モジュール 1/2」。 */
  summary: string;
  overclock: {
    on: boolean;
    /** 入れる（切る）と何が増えるか（減るか）。 */
    effect?: RowEffect;
  };
  slots: SlotView[];
  /**
   * モジュールの説明の一覧（速度・生産性・効率。いつも見せる：触って選ぶ人もキーボードの人も、
   * 選ぶ前に読めるように）。
   */
  modules: { kind: ModuleKind; name: string; desc: string }[];
  /** 枠を増やすボタン（もう2つなら無い）。 */
  buySlot?: {
    costText: string;
    affordable: boolean;
    ariaLabel: string;
    /** 払えないとき「あと12秒」。 */
    wait?: string;
  };
}

/** 閉じているときの一行「オーバークロック 切・モジュール 1/2」。 */
function summaryText(cur: Readonly<LayerSetting>): string {
  const used = cur.modules.slice(0, cur.slots).filter(Boolean).length;
  return [
    t(cur.overclock ? "ui.layer.summary.ocOn" : "ui.layer.summary.ocOff"),
    cur.slots > 0
      ? t("ui.layer.summary.mods", { used, slots: Math.min(cur.slots, MAX_SLOTS) })
      : t("ui.layer.summary.noSlot"),
  ].join(t("ui.layer.summary.join"));
}

/** 買った枠 index と、その選択肢。preview は、設定をそれに変えると何が増えるか（減るか）。 */
function slotView(
  cur: Readonly<LayerSetting>,
  index: number,
  preview: (next: LayerSetting) => RowEffect | undefined,
): SlotView {
  const module = cur.modules[index] ?? null;
  const choices = [null, ...MODULE_KINDS].map((kind): ModuleChoice => {
    // いまはまっているものなら「変えると」は無い（withModule が null）
    const next = withModule(cur, index, kind);
    const effect = next ? preview(next) : undefined;
    return {
      kind,
      name: kind === null ? t("ui.layer.slotEmpty") : t(`module.${kind}.name`),
      ...(kind !== null ? { desc: t(`module.${kind}.desc`) } : {}),
      selected: module === kind,
      ...(effect ? { effect } : {}),
    };
  });
  return { index, label: t("ui.layer.slot", { n: index + 1 }), module, choices };
}

/** 枠を増やすボタン（もう上限なら無い）。layerName は読み上げに入れる層の名前。 */
function buySlotButton(
  s: GameState,
  c: Content,
  layer: string,
  layerName: string,
): LayerSettingsView["buySlot"] {
  const cost = nextSlotCost(s, c, layer);
  if (cost === null) return undefined;
  const costText = moneyText(cost);
  const affordable = s.money >= cost;
  const wait = affordable ? undefined : waitText(cost, s.money, ratesFor(s, c).moneyPerSec);
  return {
    costText,
    affordable,
    ariaLabel: t("ui.layer.slotBuyAria", { layer: layerName, cost: costText }),
    ...(wait ? { wait } : {}),
  };
}

/**
 * 置く層 layer の設定のまとまり。深さが足りない（50m より上）・層ではない（地上など）なら null。
 * オーバークロックのスイッチとモジュールの選択肢には、変えると何が増えるか（減るか）を付ける。
 */
export function layerSettingsView(
  s: GameState,
  c: Content,
  layer: string,
): LayerSettingsView | null {
  if (!canConfigure(s, c, layer)) return null;
  const name = nameOf(c.layers, layer);
  const cur = settingOf(s, layer);
  const preview = (next: LayerSetting) => gainEffect(settingGain(s, c, layer, next), c, "set");
  const ocEffect = preview({ ...cur, overclock: !cur.overclock });
  const slots: SlotView[] = [];
  for (let i = 0; i < Math.min(cur.slots, MAX_SLOTS); i++) slots.push(slotView(cur, i, preview));
  const buySlot = buySlotButton(s, c, layer, name);
  return {
    layer,
    label: t("ui.layer.aria", { layer: name }),
    summary: summaryText(cur),
    overclock: { on: cur.overclock, ...(ocEffect ? { effect: ocEffect } : {}) },
    slots,
    modules: MODULE_KINDS.map((kind) => ({
      kind,
      name: t(`module.${kind}.name`),
      desc: t(`module.${kind}.desc`),
    })),
    ...(buySlot ? { buySlot } : {}),
  };
}
