// ゲームの状態から HUD に出すもの（HudView）を作る。純粋（DOM に触らない）。
// 毎秒10回作り直すので、開いていないタブの行は作らない。
import { BALANCE, t } from "../content";
import type { Content, Placement, PointUpgradeDef } from "../content";
import { machineLevelCost, ownedCount, type BuyAmount } from "../core/actions";
import { canFeed, feedsToNextPoint } from "../core/cat";
import { clockOf, formatClock, type DayPeriod } from "../core/daytime";
import { isUnlocked, unlockedLayers } from "../core/dig";
import { isCatHappy } from "../core/effects";
import type { Game } from "../core/game";
import type { NodeStage } from "../core/graph";
import { guideFinished } from "../core/guide";
import { liveFor } from "../core/live";
import { formatCount, formatJa } from "../core/numbers";
import { pendingBlueprints } from "../core/prestige";
import { upgradeGain } from "../core/purchase-gain";
import type { GameState } from "../core/types";
import { achievementList, type AchievementList } from "./achievement-list";
import { chips, type Chip } from "./chips";
import { cityTab, cityView, type CityView } from "./city-view";
import { extrasUnlocked, extrasView, netMoneyPerSec, type ExtrasView } from "./extras-view";
import { gainEffect, waitText, type RowEffect } from "./gain-text";
import { guideView, type GuideView } from "./guide-view";
import { layerSettingsView, type LayerSettingsView } from "./layer-settings-view";
import { lockedPreview, type LockedRow } from "./locked-rows";
import { nextLayerText } from "./next-layer";
import { processLineView, type ProcessLineView } from "./process-view";
import { rateUnit, type RateUnit } from "./rate-unit";
import { recordList, type RecordList } from "./records";
import { machineRow, type HomeInfo, type MergeRow } from "./shop-rows";
import { moneyText, nameOf } from "./text";

// 画面の部品は、これらも hud.svelte.ts（ここを丸ごと出し直している）から読む
export { formatCount };
export {
  faceOnScreen,
  guideReviewRows,
  guideShift,
  guideText,
  overlaps,
  type CameraInfo,
} from "./guide-view";
export type { LockedRow };

export interface ShopRow {
  id: string;
  name: string;
  desc: string;
  /** 所持数（機械）またはレベル（機械のレベル上げ）。 */
  count?: number;
  costText: string;
  affordable: boolean;
  placement?: Placement;
  /** 機械：押したときに買う台数と、まとめ買いの「×37」。 */
  buyCount?: number;
  amountText?: string;
  /** 機械：その層にしか置けない（置く層が別なら買えない）。 */
  home?: HomeInfo;
  /** 機械・効果：買うと何が増えるか（増えないならそのわけ）。 */
  effect?: RowEffect;
  /** 機械・効果：買えないとき、いまの収入で買えるまでの時間「あと12秒」。 */
  wait?: string;
  /** 機械：置く層でまとめられるとき、改良型・上位型にまとめるボタン。 */
  merges?: MergeRow[];
  /** 掘る速さが増える機械：次の層までの時間の変わり方。 */
  saved?: RowEffect;
}
export interface LineView {
  layer: string;
  name: string;
  bottleneck: NodeStage | null;
  /** bottleneck と同じだけ詰まっているもう1つの工程（LayerLine.alsoLimits）。 */
  alsoLimits?: NodeStage | null;
}
export interface HudView {
  money: number;
  moneyPerSec: number;
  orePerSec: number;
  powerUse: number;
  powerGen: number;
  catPoints: number;
  depth: number;
  /** 「鉄鉱層まで あと5分」（いちばん深い層まで来ていれば null）。 */
  nextLayer: string | null;
  /** 地上の日付と時刻（24 分で一日、core/daytime.ts）。 */
  clock: { day: number; time: string; period: DayPeriod };
  mood: number;
  catHappy: boolean;
  canFeed: boolean;
  feedCooldownMs: number;
  /** 次の猫ポイントまでの進み（0..1）と、あと何回の餌か。 */
  catPointProgress: number;
  feedsToNextPoint: number;
  chips: Chip[];
  /** 置く層の選択肢。earn：その層のいまの稼ぎ「+1.2万/秒」（稼いでいない層は null。地図の「数値」と一緒に隠す）。 */
  layers: { id: string; name: string; earn: string | null }[];
  lines: LineView[];
  /** 機械の値段と台数は、この層（置く層）に置くときのもの。 */
  placeLayer: string;
  /** 置く層の設定（オーバークロック・モジュールの枠）。50m より上・「機械」タブ以外では null。 */
  layerSettings: LayerSettingsView | null;
  /** 置く層の鉱石処理の一行。鉱石処理の研究が無い・「機械」タブ以外では null。 */
  processLine: ProcessLineView | null;
  machines: ShopRow[];
  machinesLocked: LockedRow[];
  /** 機械のまとめ買いの数（値段はその台数の合計）。 */
  buyAmount: BuyAmount;
  /** 速さを見せる単位（/秒 か /時）。 */
  rateUnit: RateUnit;
  upgrades: ShopRow[];
  upgradesLocked: LockedRow[];
  upgradesOwned: number;
  catUpgrades: ShopRow[];
  catUpgradesOwned: number;
  levels: ShopRow[];
  blueprints: { pending: number; unspent: number; total: number };
  bpUpgrades: ShopRow[];
  bpUpgradesLocked: LockedRow[];
  feverSpot: { layer: string; v: number } | null;
  /** はじめての案内の、いま出す一行と目印（隠している・終わったなら null）。 */
  guide: GuideView | null;
  /** 案内を×で隠している（終わってはいない）。「ガイドを表示」を出す。 */
  guideHidden: boolean;
  /** 「実績」タブ：すべての実績と特典。 */
  achievements: AchievementList;
  /** 「実績」タブのいちばん上の記録（プレイ時間と放置時間：Ruling BC）。 */
  records: RecordList;
  /** 「地底」タブ（ワーム・季節の鉱石・工房）を出すか。 */
  extrasTab: boolean;
  /** 「地底」タブの中身（ほかのタブを開いているときは null）。 */
  extras: ExtrasView | null;
  /** 「都市」タブ（工場都市：Ruling AW）を出すか（2周目から）。 */
  cityTab: boolean;
  /** 「都市」タブの中身（ほかのタブを開いているときは null）。 */
  city: CityView | null;
}
export type ShopTab =
  | "machines"
  | "effects"
  | "cat"
  | "prestige"
  | "city"
  | "achievements"
  | "extras";
/**
 * ショップのタブの並び。都市（Ruling AW：2周目から）は転生のすぐ後ろ、地底（50 m から）はいちばん後ろ。
 * スマホ（390px）でも7つ並ぶ（e2e の shop.spec.ts）。
 */
export function shopTabs(city: boolean, extras: boolean): ShopTab[] {
  const out: ShopTab[] = ["machines", "effects", "cat", "prestige"];
  if (city) out.push("city");
  out.push("achievements");
  if (extras) out.push("extras");
  return out;
}
const catPointsText = (n: number) => t("ui.cost.catPoints", { n: formatCount(n) });
const blueprintsText = (n: number) => t("ui.cost.blueprints", { n: formatCount(n) });

/** defs のうち、まだ持っていないもの。 */
function notOwned<T extends { id: string }>(defs: readonly T[], owned: readonly string[]): T[] {
  return defs.filter((d) => !owned.includes(d.id));
}

/** defs のうち、いま買えるように並べるもの：持っていなくて、解放済み。安い順。 */
function onSale<T extends PointUpgradeDef>(
  defs: readonly T[],
  owned: readonly string[],
  s: GameState,
): T[] {
  return defs
    .filter((u) => !owned.includes(u.id) && isUnlocked(u.unlock, s))
    .sort((a, b) => a.cost - b.cost);
}

/** 「効果」タブ：お金で買う強化（買うと何が増えるか・いつ買えるかつき）。 */
function upgradeRows(s: GameState, c: Content, moneyPerSec: number): ShopRow[] {
  return onSale(c.upgrades, s.upgrades, s).map((u) => {
    const effect = gainEffect(upgradeGain(s, c, u.id), c);
    const wait = waitText(u.cost, s.money, moneyPerSec);
    return {
      id: u.id,
      name: t(u.nameKey),
      desc: t(u.descKey),
      costText: moneyText(u.cost),
      affordable: s.money >= u.cost,
      ...(effect ? { effect } : {}),
      ...(wait ? { wait } : {}),
    };
  });
}

/** ポイントで買う強化（「猫」タブの猫ポイント、「転生」タブの設計図）。points は持っているポイント。 */
function pointUpgradeRows(
  s: GameState,
  defs: readonly PointUpgradeDef[],
  owned: readonly string[],
  points: number,
  costText: (cost: number) => string,
): ShopRow[] {
  return onSale(defs, owned, s).map((u) => ({
    id: u.id,
    name: t(u.nameKey),
    desc: t(u.descKey),
    costText: costText(u.cost),
    affordable: points >= u.cost,
  }));
}

/** 「猫」タブ：猫ポイントで上げる機械のレベル（持っている種類だけ）。 */
function levelRows(s: GameState, c: Content): ShopRow[] {
  return c.machines
    .filter((d) => ownedCount(s, d.id) > 0)
    .map((d) => {
      const lv = s.machineLevels[d.id] ?? 0;
      const cost = machineLevelCost(lv);
      return {
        id: d.id,
        name: t(d.nameKey),
        desc: t("ui.level.desc", { pct: lv }),
        count: lv,
        costText: catPointsText(cost),
        affordable: s.cat.points >= cost,
      };
    });
}

/**
 * ゲームの今の状態から HUD に出すものをまとめる（純粋。DOM に触らない）。
 * placeLayer は機械を置く層（解放済みでなければ、いちばん深い解放済みの層）。
 * buyAmount は機械のまとめ買いの数。tab を渡すと、ショップはそのタブの行だけを作り、
 * ほかのタブの行は空にする（毎秒10回作り直すので、見ていないタブは作らない）。省けば全部。
 */
export function buildView(
  game: Game,
  placeLayer?: string | null,
  buyAmount: BuyAmount = 1,
  tab?: ShopTab,
): HudView {
  const s = game.state;
  const c = game.content;
  const r = game.rates();
  const live = liveFor(s, c, r);
  const open = unlockedLayers(s, c);
  const place = (open.find((l) => l.id === placeLayer) ?? open.at(-1))?.id ?? "";
  const shows = (which: ShopTab) => tab === undefined || tab === which;

  let orePerSec = 0;
  for (const l of r.lines) orePerSec += l.ore + l.ingot;

  return {
    money: s.money,
    // ワームが吸う分・部品に回す延べ棒の分は引いて出す（どちらも無ければ r.moneyPerSec のまま）
    moneyPerSec: netMoneyPerSec(s, c, r),
    orePerSec,
    powerUse: r.powerUse,
    powerGen: r.powerGen,
    catPoints: s.cat.points,
    depth: s.depth,
    nextLayer: nextLayerText(s.depth, c, r.digMetersPerSec),
    clock: clockView(s),
    mood: s.cat.mood,
    catHappy: isCatHappy(s),
    canFeed: canFeed(s),
    feedCooldownMs: canFeed(s) ? 0 : BALANCE.catFeedCooldownMs - (s.now - s.cat.lastFedAt),
    catPointProgress: Math.max(0, Math.min(1, s.cat.pointProgress)),
    feedsToNextPoint: feedsToNextPoint(s, c),
    chips: chips(s, c, r.powerEfficiency),
    layers: open.map((l) => {
      const money = live.layers.get(l.id)?.money ?? 0;
      return {
        id: l.id,
        name: t(l.nameKey),
        earn: money > 0 ? t("ui.perSec", { rate: formatJa(money) }) : null,
      };
    }),
    placeLayer: place,
    layerSettings: shows("machines") ? layerSettingsView(s, c, place) : null,
    processLine: shows("machines") ? processLineView(s, c, place) : null,
    lines: r.lines.map((l) => ({
      layer: l.layer,
      name: nameOf(c.layers, l.layer),
      bottleneck: l.bottleneck,
      alsoLimits: l.alsoLimits ?? null,
    })),
    machines: shows("machines")
      ? c.machines
          .filter((d) => isUnlocked(d.unlock, s))
          .map((d) => machineRow(s, c, d, place, buyAmount))
      : [],
    machinesLocked: shows("machines") ? lockedPreview(c.machines, s, c) : [],
    buyAmount,
    rateUnit: rateUnit(),
    upgrades: shows("effects") ? upgradeRows(s, c, r.moneyPerSec) : [],
    upgradesLocked: shows("effects") ? lockedPreview(notOwned(c.upgrades, s.upgrades), s, c) : [],
    upgradesOwned: s.upgrades.length,
    catUpgrades: shows("cat")
      ? pointUpgradeRows(s, c.catUpgrades, s.cat.upgrades, s.cat.points, catPointsText)
      : [],
    catUpgradesOwned: s.cat.upgrades.length,
    levels: shows("cat") ? levelRows(s, c) : [],
    blueprints: {
      pending: pendingBlueprints(s),
      unspent: s.blueprints.unspent,
      total: s.blueprints.total,
    },
    bpUpgrades: shows("prestige")
      ? pointUpgradeRows(
          s,
          c.blueprintUpgrades,
          s.blueprints.upgrades,
          s.blueprints.unspent,
          blueprintsText,
        )
      : [],
    bpUpgradesLocked: shows("prestige")
      ? lockedPreview(notOwned(c.blueprintUpgrades, s.blueprints.upgrades), s, c)
      : [],
    feverSpot: s.fever.spot ? { layer: s.fever.spot.layer, v: s.fever.spot.v } : null,
    guide: guideView(s),
    guideHidden: s.guide.hidden && !guideFinished(s),
    achievements: shows("achievements") ? achievementList(s, c) : NO_ACHIEVEMENTS,
    records: shows("achievements") ? recordList(s) : NO_RECORDS,
    extrasTab: extrasUnlocked(s),
    extras: shows("extras") ? extrasView(s, c, r) : null,
    cityTab: cityTab(s),
    city: shows("city") && cityTab(s) ? cityView(s, c) : null,
  };
}

/** 「実績」タブを開いていないときの空の一覧。 */
const NO_ACHIEVEMENTS: AchievementList = { header: "", done: 0, total: 0, rows: [] };
/** 「実績」タブを開いていないときの空の記録。 */
const NO_RECORDS: RecordList = { title: "", rows: [] };

/** 地図の操作の列の上に出す「3日目 14:05」と時間帯。 */
export function clockView(s: GameState): HudView["clock"] {
  const c = clockOf(s);
  return { day: c.day, time: formatClock(c), period: c.period };
}

/** 「いまのボトルネック：表土の運搬」の {stage} 部分。出荷は全層共通なので層名を付けない。 */
export function bottleneckText(line: LineView | undefined): string | null {
  if (!line?.bottleneck) return null;
  // 採掘と運搬がちょうど同じだけ詰まっているときは両方（ショップの行の「一緒に増やす」と合わせる）
  const stage = line.alsoLimits
    ? t("ui.bottleneck.both", {
        a: t(`stage.${line.bottleneck}`),
        b: t(`stage.${line.alsoLimits}`),
      })
    : t(`stage.${line.bottleneck}`);
  return t("ui.bottleneck", {
    stage: line.bottleneck === "ship" ? stage : t("ui.bottleneck.at", { layer: line.name, stage }),
  });
}
