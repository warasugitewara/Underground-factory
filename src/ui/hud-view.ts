// ゲームの状態から HUD に出すもの（HudView）を作る。純粋（DOM に触らない）。
// 毎秒10回作り直すので、開いていないタブの行は作らない。
import { BALANCE, t } from "../content";
import type { Content, Placement, Unlock } from "../content";
import { machineLevelCost, ownedCount, type BuyAmount } from "../core/actions";
import { canFeed, feedsToNextPoint } from "../core/cat";
import { clockOf, formatClock, type DayPeriod } from "../core/daytime";
import { isUnlocked, unlockedLayers } from "../core/dig";
import { isCatHappy } from "../core/effects";
import type { Game } from "../core/game";
import type { NodeStage } from "../core/graph";
import {
  GUIDE_STEPS,
  guideFinished,
  guideLine,
  guideReview,
  guideTarget,
  secondLayerDepth,
  type GuideLine,
  type GuideReviewStep,
  type GuideTarget,
} from "../core/guide";
import { liveFor } from "../core/live";
import { formatCount, formatJa } from "../core/numbers";
import { pendingBlueprints } from "../core/prestige";
import { upgradeGain } from "../core/purchase-gain";
import type { GameState } from "../core/types";
import { worldFrame, type Rect } from "../render/world";
import { achievementList, type AchievementList } from "./achievement-list";
import { chips, type Chip } from "./chips";
import { cityTab, cityView, type CityView } from "./city-view";
import { extrasUnlocked, extrasView, netMoneyPerSec, type ExtrasView } from "./extras-view";
import { nextLayerText } from "./next-layer";
import { rateUnit, type RateUnit } from "./rate-unit";
import { recordList, type RecordList } from "./records";
import {
  gainEffect,
  layerSettingsView,
  machineRow,
  processLineView,
  waitText,
  type HomeInfo,
  type LayerSettingsView,
  type MergeRow,
  type ProcessLineView,
  type RowEffect,
} from "./shop-rows";

/** 未解放の項目は、近いものから何件まで「？？？」で見せるか。 */
const LOCKED_PREVIEW = 3;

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
}
export interface LockedRow {
  id: string;
  text: string;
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
export interface GuideView {
  line: GuideLine;
  target: GuideTarget;
}

export interface CameraInfo {
  x: number;
  y: number;
  zoom: number;
  viewW: number;
  viewH: number;
}

export { formatCount };
const money = (n: number) => t("ui.moneyValue", { n: formatCount(n) });

/** 未解放の条件。もうそろっている設計図アップグレードは書かない（足りないものだけ）。 */
function lockText(u: Unlock | undefined, s: GameState, c: Content): string {
  const parts: string[] = [];
  if (u?.depth) parts.push(t("ui.lock.depth", { depth: u.depth }));
  if (u?.machine) {
    const def = c.machines.find((m) => m.id === u.machine!.id);
    parts.push(
      t("ui.lock.machine", { name: def ? t(def.nameKey) : u.machine.id, count: u.machine.count }),
    );
  }
  if (u?.blueprintUpgrade && !s.blueprints.upgrades.includes(u.blueprintUpgrade)) {
    const def = c.blueprintUpgrades.find((b) => b.id === u.blueprintUpgrade);
    parts.push(t("ui.lock.blueprint", { name: def ? t(def.nameKey) : u.blueprintUpgrade }));
  }
  if (u?.achievements !== undefined) parts.push(t("ui.lock.achievements", { n: u.achievements }));
  // 移転の回数は、そろっていれば書かない（2周目からの強化で、毎回「移転1回」と出さない）
  if (u?.relocations !== undefined && !(s.stats.relocations >= u.relocations)) {
    parts.push(t("ui.lock.relocations", { n: u.relocations }));
  }
  if (u?.stageUnits) {
    parts.push(
      t("ui.lock.stageUnits", {
        stage: t(`stage.${u.stageUnits.stage}`),
        count: u.stageUnits.count,
      }),
    );
  }
  return t("ui.locked", { cond: parts.join(t("ui.lock.join")) });
}

/**
 * 未解放の見せる順：深さの近いものから。深さの無い、台数の要るもの（熟練：Ruling AX）は深さの後ろに、
 * 要る台数の少ない順で。実績の数だけで開くもの（子猫）は深さで並べられないので、いちばん後ろに回す
 * （先頭に並ぶと、近い深さで開くものが見えなくなる）。
 */
function previewOrder(u: Unlock | undefined): number {
  if (u?.depth === undefined && u?.achievements !== undefined) return Number.MAX_VALUE;
  if (u?.depth === undefined && u?.stageUnits) return STAGE_UNITS_ORDER + u.stageUnits.count;
  return u?.depth ?? 0;
}
/** 台数で開くものを、どの深さよりも後ろに並べるための下駄。 */
const STAGE_UNITS_ORDER = 1e12;

/**
 * まだ「？？？」の一覧にも出さないもの（unlock.hidden：エンドコンテンツ）。深さ以外の条件
 * （設計図アップグレード・移転の回数）がそろうまで隠す。そろえば、あとは深さを待つものとして見せる。
 */
function secret(u: Unlock | undefined, s: GameState): boolean {
  if (!u?.hidden) return false;
  if (u.blueprintUpgrade !== undefined && !s.blueprints.upgrades.includes(u.blueprintUpgrade)) {
    return true;
  }
  return u.relocations !== undefined && !(s.stats.relocations >= u.relocations);
}

function lockedPreview<T extends { id: string; unlock?: Unlock }>(
  defs: T[],
  s: GameState,
  c: Content,
): LockedRow[] {
  return defs
    .filter((d) => !isUnlocked(d.unlock, s) && !secret(d.unlock, s))
    .sort((a, b) => previewOrder(a.unlock) - previewOrder(b.unlock))
    .slice(0, LOCKED_PREVIEW)
    .map((d) => ({ id: d.id, text: lockText(d.unlock, s, c) }));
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
  const layerName = new Map(c.layers.map((l) => [l.id, t(l.nameKey)]));
  const open = unlockedLayers(s, c);
  const place = open.some((l) => l.id === placeLayer) ? placeLayer! : (open.at(-1)?.id ?? "");

  let orePerSec = 0;
  for (const l of r.lines) orePerSec += l.ore + l.ingot;

  const shows = (which: ShopTab) => tab === undefined || tab === which;

  const machines: ShopRow[] = !shows("machines")
    ? []
    : c.machines
        .filter((d) => isUnlocked(d.unlock, s))
        .map((d) => machineRow(s, c, d, place, buyAmount));

  const upgrades: ShopRow[] = !shows("effects")
    ? []
    : c.upgrades
        .filter((u) => !s.upgrades.includes(u.id) && isUnlocked(u.unlock, s))
        .sort((a, b) => a.cost - b.cost)
        .map((u) => {
          const effect = gainEffect(upgradeGain(s, c, u.id), c);
          const wait = waitText(u.cost, s.money, r.moneyPerSec);
          return {
            id: u.id,
            name: t(u.nameKey),
            desc: t(u.descKey),
            costText: money(u.cost),
            affordable: s.money >= u.cost,
            ...(effect ? { effect } : {}),
            ...(wait ? { wait } : {}),
          };
        });

  const catUpgrades: ShopRow[] = !shows("cat")
    ? []
    : c.catUpgrades
        .filter((u) => !s.cat.upgrades.includes(u.id) && isUnlocked(u.unlock, s))
        .sort((a, b) => a.cost - b.cost)
        .map((u) => ({
          id: u.id,
          name: t(u.nameKey),
          desc: t(u.descKey),
          costText: t("ui.cost.catPoints", { n: formatCount(u.cost) }),
          affordable: s.cat.points >= u.cost,
        }));

  const levels: ShopRow[] = !shows("cat")
    ? []
    : c.machines
        .filter((d) => ownedCount(s, d.id) > 0)
        .map((d) => {
          const lv = s.machineLevels[d.id] ?? 0;
          const cost = machineLevelCost(lv);
          return {
            id: d.id,
            name: t(d.nameKey),
            desc: t("ui.level.desc", { pct: lv }),
            count: lv,
            costText: t("ui.cost.catPoints", { n: formatCount(cost) }),
            affordable: s.cat.points >= cost,
          };
        });

  const bpUpgrades: ShopRow[] = !shows("prestige")
    ? []
    : c.blueprintUpgrades
        .filter((u) => !s.blueprints.upgrades.includes(u.id) && isUnlocked(u.unlock, s))
        .sort((a, b) => a.cost - b.cost)
        .map((u) => ({
          id: u.id,
          name: t(u.nameKey),
          desc: t(u.descKey),
          costText: t("ui.cost.blueprints", { n: formatCount(u.cost) }),
          affordable: s.blueprints.unspent >= u.cost,
        }));

  const fedAgo = s.now - s.cat.lastFedAt;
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
    feedCooldownMs: canFeed(s) ? 0 : BALANCE.catFeedCooldownMs - fedAgo,
    catPointProgress: Math.max(0, Math.min(1, s.cat.pointProgress)),
    feedsToNextPoint: feedsToNextPoint(s, c),
    chips: chips(s, c, r.powerEfficiency),
    layers: open.map((l) => {
      const money = live.layers.get(l.id)?.money;
      return {
        id: l.id,
        name: t(l.nameKey),
        earn: money !== undefined && money > 0 ? t("ui.perSec", { rate: formatJa(money) }) : null,
      };
    }),
    placeLayer: place,
    layerSettings: shows("machines") ? layerSettingsView(s, c, place) : null,
    processLine: shows("machines") ? processLineView(s, c, place) : null,
    lines: r.lines.map((l) => ({
      layer: l.layer,
      name: layerName.get(l.layer) ?? l.layer,
      bottleneck: l.bottleneck,
      alsoLimits: l.alsoLimits ?? null,
    })),
    machines,
    machinesLocked: shows("machines") ? lockedPreview(c.machines, s, c) : [],
    buyAmount,
    rateUnit: rateUnit(),
    upgrades,
    upgradesLocked: shows("effects")
      ? lockedPreview(
          c.upgrades.filter((u) => !s.upgrades.includes(u.id)),
          s,
          c,
        )
      : [],
    upgradesOwned: s.upgrades.length,
    catUpgrades,
    catUpgradesOwned: s.cat.upgrades.length,
    levels,
    blueprints: {
      pending: pendingBlueprints(s),
      unspent: s.blueprints.unspent,
      total: s.blueprints.total,
    },
    bpUpgrades,
    bpUpgradesLocked: shows("prestige")
      ? lockedPreview(
          c.blueprintUpgrades.filter((u) => !s.blueprints.upgrades.includes(u.id)),
          s,
          c,
        )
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

/** 上の帯の「3日目 14:05」と時間帯。 */
export function clockView(s: GameState): HudView["clock"] {
  const c = clockOf(s);
  return { day: c.day, time: formatClock(c), period: c.period };
}

function guideView(s: GameState): GuideView | null {
  const line = guideLine(s);
  return line ? { line, target: guideTarget(s) } : null;
}

/** 見返す案内の一覧の1行（「その他」→「遊び方のガイドを見る」）。 */
export interface GuideReviewRow {
  id: string;
  /** 「1/8」 */
  n: string;
  text: string;
  state: GuideReviewStep["state"];
}

/** 案内の全段を、上の帯と同じ文言で（隠していても、終わっていても）。 */
export function guideReviewRows(s: GameState, c: Content, mobile: boolean): GuideReviewRow[] {
  const total = GUIDE_STEPS.length;
  return guideReview(s, c).map((r) => ({
    id: r.id,
    n: `${r.index + 1}/${total}`,
    text: guideText({ kind: "step", index: r.index, total, id: r.id }, mobile, c).text,
    state: r.state,
  }));
}

/** 案内の一行の文言。label は「次にやること 2/8」（締めの一行には無い）。 */
export function guideText(
  line: GuideLine,
  mobile: boolean,
  c: Content,
): { label: string | null; text: string } {
  if (line.kind === "closing") return { label: null, text: t("ui.guide.closing") };
  return {
    label: t("ui.guide.label", { n: line.index + 1, total: line.total }),
    text: t(`ui.guide.step.${line.id}`, {
      verb: t(mobile ? "ui.guide.verb.tap" : "ui.guide.verb.click"),
      shop: t(mobile ? "ui.guide.shop.sheet" : "ui.guide.shop.side"),
      key: mobile ? "" : t("ui.guide.key.pc"),
      depth: secondLayerDepth(c),
    }),
  };
}

/** 掘削面の画面上の四角（マップの canvas 座標。HUD と同じ）。 */
export function faceOnScreen(s: GameState, c: Content, cam: CameraInfo): Rect {
  const f = worldFrame(s, c).digFace;
  return {
    x: (f.x - cam.x) * cam.zoom + cam.viewW / 2,
    y: (f.y - cam.y) * cam.zoom + cam.viewH / 2,
    w: f.w * cam.zoom,
    h: f.h * cam.zoom,
  };
}

/**
 * 案内の帯を掘削面に重ねないための縦のずらし（px）。box は帯のもとの場所、zone は掘削面とその上の
 * 掘る案内。重ならなければ 0、重なるなら掘削面のすぐ下へ（bottom より下にはみ出さないとき）。
 * どこにも入らなければ null（そのときだけ隠す）。以前は重なるたびに隠していたので、掘り進んだり
 * 地図を動かしたりすると、案内が途中で消えて見えた（試遊の声）。
 */
export function guideShift(box: Rect, zone: Rect, bottom: number, gap = 8): number | null {
  if (!overlaps(box, zone)) return 0;
  const below = zone.y + zone.h + gap - box.y;
  if (box.y + below + box.h <= bottom) return Math.round(below);
  return null;
}

/** 2 つの四角が重なるか（辺が触れるだけなら重ならない）。 */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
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
