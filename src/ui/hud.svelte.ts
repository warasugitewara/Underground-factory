import { BALANCE, t } from "../content";
import type { Content, EffectTarget, Placement, Unlock } from "../content";
import { machineLevelCost, ownedCount, type BuyAmount } from "../core/actions";
import { canFeed, feedsToNextPoint } from "../core/cat";
import { comboCount } from "../core/combo";
import { specialChipText } from "../content/fever-text";
import { isUnlocked, unlockedLayers } from "../core/dig";
import { collectEffects, isCatHappy, mult, purchasedEffects } from "../core/effects";
import type { Game } from "../core/game";
import {
  guideFinished,
  guideLine,
  guideTarget,
  secondLayerDepth,
  type GuideLine,
  type GuideTarget,
} from "../core/guide";
import { overclockedLayers } from "../core/layer-settings";
import { formatCount, formatJa } from "../core/numbers";
import type { OfflineReport } from "../core/offline";
import { pendingBlueprints } from "../core/prestige";
import type { NodeStage } from "../core/graph";
import { newGame } from "../core/state";
import { BALANCE_REV, type GameState } from "../core/types";
import type { MachineHover, MapView } from "../render/map-view";
import { layoutWorld, type Rect } from "../render/world";
import type { SaveStatus } from "../save/autosave";
import { downloadSaveFile, importText, toShareText } from "../save/transfer";
import { slotIsAhead } from "../save/storage";
import { achievementList, achievementPct, type AchievementList } from "./achievement-list";
import { loadBuyAmount, saveBuyAmount } from "./buy-amount";
import { loadRateUnit, rateUnit, saveRateUnit, setRateUnit, type RateUnit } from "./rate-unit";
import { loadMapNumbers, saveMapNumbers } from "./map-numbers";
import { nextLayerText } from "./next-layer";
import { recordList, type RecordList } from "./records";
import { liveFor } from "../core/live";
import { logFirstErrorPerStage } from "../loop";
import { upgradeGain } from "../core/purchase-gain";
import {
  extraChips,
  extrasUnlocked,
  extrasView,
  netMoneyPerSec,
  type ExtrasView,
} from "./extras-view";
import {
  gainEffect,
  layerSettingsView,
  machineRow,
  processLineView,
  waitText,
  type HomeInfo,
  type LayerSettingsView,
  type ProcessLineView,
  type MergeRow,
  type RowEffect,
} from "./shop-rows";

/** 未解放の項目は、近いものから何件まで「？？？」で見せるか。 */
const LOCKED_PREVIEW = 3;
/** これより短い留守は「おかえり」を出さない（タブの切り替え程度）。 */
const WELCOME_MIN_MS = 60_000;
const TOAST_MS = 4_000;
/** 一度に出すお知らせの数（古いものから消す）。 */
export const MAX_TOASTS = 3;
/** まとめた実績のお知らせに名前を出す数。 */
const TOAST_NAMES = 2;
const REFRESH_MS = 100;
const MOBILE_QUERY = "(max-width: 767px)";
/**
 * PC で画面の右がショップと拡大縮小の列に隠れる幅（px）：右の余白 16 + ショップ 300 + 16 +
 * 列 44 + 8。スマホではショップは下のシートで、列は小さいので 0。
 */
export const MAP_INSET_RIGHT = 384;
/** 効果チップはこれ以上並べず、残りを「+N」にまとめる。 */
const MAX_CHIPS = 8;

export type ChipTone = "amber" | "teal" | "warn" | "fever";
export interface Chip {
  key: string;
  label: string;
  tone: ChipTone;
  /** まとめたチップ（「+N」）の中身。 */
  title?: string;
}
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
}
export type ShopTab = "machines" | "effects" | "cat" | "prestige" | "achievements" | "extras";
export interface GuideView {
  line: GuideLine;
  target: GuideTarget;
}

/** "0:42" 形式。 */
export function clock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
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
  if (u?.relocations !== undefined) parts.push(t("ui.lock.relocations", { n: u.relocations }));
  return t("ui.locked", { cond: parts.join(t("ui.lock.join")) });
}

/**
 * 未解放の見せる順：深さの近いものから。実績の数だけで開くもの（子猫）は深さで並べられないので
 * 後ろに回す（先頭に並ぶと、近い深さで開くものが見えなくなる）。
 */
function previewOrder(u: Unlock | undefined): number {
  if (u?.depth === undefined && u?.achievements !== undefined) return Number.MAX_VALUE;
  return u?.depth ?? 0;
}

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

function targetKey(tg: EffectTarget): string {
  if (tg.kind === "machine") return `machine:${tg.id}`;
  if (tg.kind === "stage") return `stage:${tg.stage}`;
  return tg.kind;
}

function targetName(tg: EffectTarget, c: Content): string {
  if (tg.kind === "machine") {
    const def = c.machines.find((m) => m.id === tg.id);
    return def ? t(def.nameKey) : tg.id;
  }
  if (tg.kind === "stage") return t("ui.target.stage", { stage: t(`stage.${tg.stage}`) });
  return t(`ui.target.${tg.kind}`);
}

/** 倍率を「+25%」「×2.5」「−10%」で表す。 */
function mulLabel(name: string, m: number): string {
  if (m < 1) return t("ui.chip.down", { name, pct: Math.round((1 - m) * 100) });
  if (m >= 2) return t("ui.chip.times", { name, mul: Number(m.toFixed(2)) });
  return t("ui.chip.up", { name, pct: Math.round((m - 1) * 100) });
}

export function chips(s: GameState, c: Content, powerEfficiency: number): Chip[] {
  const eff = collectEffects(s, c);
  const out: Chip[] = [];
  // 2つ以上のフィーバーが同時に効いていればコンボの札を先頭に
  const combo = comboCount(s);
  if (combo >= 2)
    out.push({ key: "combo", label: t("ui.chip.combo", { n: combo }), tone: "fever" });
  for (const f of s.fever.active) {
    if (f.endsAt <= s.now) continue;
    out.push({
      key: `fever-${f.kind}-${f.endsAt}`,
      label: t("ui.chip.fever", {
        label: t(`fever.${f.kind}.chip`),
        time: clock(f.endsAt - s.now),
      }),
      tone: "fever",
    });
  }
  for (const sp of s.fever.specials) {
    if (sp.endsAt <= s.now) continue;
    out.push({
      key: `fever-special-${sp.stage}`,
      label: t("ui.chip.fever", { label: specialChipText(sp), time: clock(sp.endsAt - s.now) }),
      tone: "fever",
    });
  }
  // 季節（C13）と地底のワーム（C6）
  out.push(...extraChips(s, c));
  if (isCatHappy(s)) {
    // 猫ボーナスの強化（catBonus）はここに含めて出す
    const bonus = BALANCE.catBonusPct * mult(eff, { kind: "catBonus" });
    out.push({
      key: "cat",
      label: t("ui.chip.cat", { pct: Math.round(bonus * 100) }),
      tone: "amber",
    });
  }
  if (powerEfficiency < 1) {
    out.push({
      key: "powerShort",
      label: t("ui.chip.powerShort", { pct: Math.floor(powerEfficiency * 100) }),
      tone: "warn",
    });
  }
  const oc = overclockedLayers(s, c);
  if (oc > 0) {
    out.push({ key: "overclock", label: t("ui.chip.overclock", { n: oc }), tone: "teal" });
  }
  // 買った効果を、対象ごとに倍率をまとめて1枚ずつ（子猫の強化＝ミルクに比例する分は別の1枚）
  const byTarget = new Map<string, { target: EffectTarget; mul: number }>();
  let kitten: number | null = null;
  for (const e of purchasedEffects(s, c)) {
    if (e.target.kind === "catBonus") continue;
    if (e.perMilk !== undefined) {
      kitten = (kitten ?? 1) * e.mul;
      continue;
    }
    const k = targetKey(e.target);
    const cur = byTarget.get(k);
    if (cur) cur.mul *= e.mul;
    else byTarget.set(k, { target: e.target, mul: e.mul });
  }
  for (const [k, { target, mul: m }] of byTarget) {
    if (Math.abs(m - 1) < 1e-9) continue;
    out.push({
      key: k,
      label: mulLabel(targetName(target, c), m),
      tone: target.kind === "powerUse" ? "teal" : "amber",
    });
  }
  if (kitten !== null) {
    out.push({
      key: "kitten",
      label: t("ui.chip.kitten", { pct: Math.round((kitten - 1) * 100) }),
      tone: "amber",
    });
  }
  if (s.blueprints.total > 0) {
    out.push({
      key: "bp",
      label: t("ui.chip.blueprints", { pct: s.blueprints.total }),
      tone: "amber",
    });
  }
  if (s.achievements.length > 0) {
    out.push({
      key: "ach",
      label: t("ui.chip.achievements", { pct: achievementPct(s.achievements.length) }),
      tone: "amber",
    });
  }
  if (out.length <= MAX_CHIPS) return out;
  // 実績のチップは押すと一覧が開くので、まとめずに最後に残す
  const ach = out.find((x) => x.key === "ach");
  const others = out.filter((x) => x !== ach);
  const keep = MAX_CHIPS - 1 - (ach ? 1 : 0);
  const shown = others.slice(0, keep);
  const rest = others.slice(keep);
  shown.push({
    key: "more",
    label: t("ui.chip.more", { n: rest.length }),
    tone: "amber",
    title: rest.map((x) => x.label).join("\n"),
  });
  if (ach) shown.push(ach);
  return shown;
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
  };
}

/** 「実績」タブを開いていないときの空の一覧。 */
const NO_ACHIEVEMENTS: AchievementList = { header: "", done: 0, total: 0, rows: [] };
/** 「実績」タブを開いていないときの空の記録。 */
const NO_RECORDS: RecordList = { title: "", rows: [] };

function guideView(s: GameState): GuideView | null {
  const line = guideLine(s);
  return line ? { line, target: guideTarget(s) } : null;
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
      depth: secondLayerDepth(c),
    }),
  };
}

/** 掘削面の画面上の四角（マップの canvas 座標。HUD と同じ）。 */
export function faceOnScreen(s: GameState, c: Content, cam: CameraInfo): Rect {
  const f = layoutWorld(s, c).digFace;
  return {
    x: (f.x - cam.x) * cam.zoom + cam.viewW / 2,
    y: (f.y - cam.y) * cam.zoom + cam.viewH / 2,
    w: f.w * cam.zoom,
    h: f.h * cam.zoom,
  };
}

/** 2 つの四角が重なるか（辺が触れるだけなら重ならない）。 */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** 「いまのボトルネック：表土の運搬」の {stage} 部分。出荷は全層共通なので層名を付けない。 */
export function bottleneckText(line: LineView | undefined): string | null {
  if (!line?.bottleneck) return null;
  const stage = t(`stage.${line.bottleneck}`);
  return t("ui.bottleneck", {
    stage: line.bottleneck === "ship" ? stage : t("ui.bottleneck.at", { layer: line.name, stage }),
  });
}

export interface Toast {
  id: number;
  text: string;
  /** 2 行目（まとめた実績の名前など）。 */
  detail?: string;
  until: number;
  /** 実績のお知らせは、出ているあいだに来た分を 1 つにまとめる。 */
  kind?: "achievement";
  names?: string[];
}
export interface CameraInfo {
  x: number;
  y: number;
  zoom: number;
  viewW: number;
  viewH: number;
}
export type ImportOutcome = { ok: true } | { ok: false; message: string };
/** HUD が使う保存の操作。 */
export interface HudSaver {
  saveNow(): void;
  /** 別のタブに譲った（いま譲った）ときは何もせず false。 */
  snapshotNow(): boolean;
  /** 「はじめから」の前に、いまの工場を間引かれない場所に書く。 */
  keepBeforeReset(): "ok" | "keptEarlier" | "otherTab" | "failed";
  /** 「はじめから」の直前の工場（無ければ null）。 */
  beforeReset(): { state: GameState; savedAt: number } | null;
}

export interface HudModel {
  readonly game: Game;
  readonly map: MapView;
  /** 10Hz で作り直すスナップショット。 */
  readonly view: HudView;
  readonly saveStatus: SaveStatus | null;
  /** 保存の操作をしてよいか（別のタブで開かれていたら false。書き出しはいつでもできる）。 */
  readonly canSave: boolean;
  readonly welcome: OfflineReport | null;
  readonly toasts: Toast[];
  readonly camera: CameraInfo | null;
  /** マップでカーソルを合わせた（タップした）機械。説明のカードを出す。 */
  readonly machineHover: MachineHover | null;
  /** 実時間（ms）。「N秒前」の表示に使う。 */
  readonly now: number;
  /** 幅768px未満（スマホ配置）。 */
  readonly mobile: boolean;
  refresh(): void;
  /** 機械を置く層を選ぶ（値段と台数の表示もその層のものになる）。 */
  setPlaceLayer(id: string): void;
  /** 機械のまとめ買いの数を選ぶ（この端末に覚えておく。セーブには入れない）。 */
  setBuyAmount(amount: BuyAmount): void;
  /** 速さの単位（/秒 か /時）を選ぶ（この端末に覚えておく。セーブには入れない）。 */
  setRateUnit(unit: RateUnit): void;
  /** 地図の「数値」を出しているか（この端末に覚えておく。はじめは出す）。 */
  readonly showNumbers: boolean;
  setShowNumbers(show: boolean): void;
  /** ショップで開いているタブ。 */
  shopTab: ShopTab;
  /** スマホのシートが開いているか（PC では常に開いて見える）。 */
  shopOpen: boolean;
  /** ショップのタブを開く（スマホではシートも開く）。実績のチップから。 */
  openShopTab(tab: ShopTab): void;
  /** 移転する（前にスナップショットを取る）。得た設計図の枚数を返す。 */
  relocate(): number;
  /** ゲームを操作して、すぐに表示を更新する。 */
  act<T>(f: (g: Game) => T): T;
  dismissWelcome(): void;
  /** 上中央に数秒だけお知らせを出す。 */
  toast(text: string): void;
  exportText(): string;
  downloadSave(): void;
  importSave(text: string): ImportOutcome;
  /** 大きなバランス調整より前のセーブを読んだとき、一度だけ出すお知らせ。 */
  readonly balanceNotice: boolean;
  /** お知らせを閉じる（印をつけて保存する。もう出さない）。 */
  dismissBalanceNotice(): void;
  /** 「はじめから」の確認を出しているか。 */
  readonly resetConfirm: boolean;
  /** 「はじめから」をしても、取ってある（いまより進んだ）前の工場をそのまま残すか（確認の文を変える）。 */
  readonly resetKeepsEarlier: boolean;
  /** 「はじめから」の確認を出す（お知らせからでも。お知らせは読んだことにする）。 */
  askReset(): void;
  cancelReset(): void;
  /**
   * はじめからやり直す：いまの工場を「はじめから」の前の工場として残し（間引かれない）、
   * 新しいゲームを始めて保存する。残せなければやり直さない。
   */
  startOver(): boolean;
  /** 「はじめから」の前の工場が残っているか（「やり直す前の工場に戻す」を出す）。 */
  readonly hasBeforeReset: boolean;
  readonly restoreConfirm: boolean;
  askRestore(): void;
  cancelRestore(): void;
  /** 「はじめから」の前の工場に戻す（いまの工場はスナップショットへ。残した工場は消さない）。 */
  restoreBeforeReset(): boolean;
  /** はじめての案内を×で隠す（保存する。「その他」の「ガイドを表示」で戻せる）。 */
  hideGuide(): void;
  showGuide(): void;
  destroy(): void;
}

/** ページ（タブ）が隠れているか。document の無いところ（テスト）では隠れていない。 */
const pageHidden = (): boolean => typeof document !== "undefined" && document.hidden === true;

class Hud implements HudModel {
  view: HudView = $state.raw() as unknown as HudView;
  #shopTab: ShopTab = $state("machines");
  shopOpen: boolean = $state(false);
  saveStatus: SaveStatus | null = $state.raw(null);
  welcome: OfflineReport | null = $state.raw(null);
  toasts: Toast[] = $state.raw([]);
  camera: CameraInfo | null = $state.raw(null);
  machineHover: MachineHover | null = $state.raw(null);
  now: number = $state(0);
  mobile: boolean = $state(false);
  showNumbers: boolean = $state(loadMapNumbers());
  readonly canSave: boolean = $derived(this.saveStatus?.kind !== "otherTab");
  balanceNotice: boolean = $state(false);
  resetConfirm: boolean = $state(false);
  resetKeepsEarlier: boolean = $state(false);
  hasBeforeReset: boolean = $state(false);
  restoreConfirm: boolean = $state(false);

  private readonly offs: (() => void)[] = [];
  private readonly timer: ReturnType<typeof setInterval>;
  private nextToast = 1;
  private placeLayer: string | null = null;
  private buyAmount: BuyAmount = loadBuyAmount();

  constructor(
    readonly game: Game,
    readonly map: MapView,
    private readonly saver: HudSaver,
    private readonly getSaveStatus: () => SaveStatus | null,
  ) {
    // 速さの単位は表示の関数が読むので、最初の表示より先に、この端末に覚えておいた単位にしておく
    setRateUnit(loadRateUnit());
    this.refresh();
    map.setNumbers(this.showNumbers);
    // HUD より先に advance されていても「おかえり」を出す
    this.showWelcome(game.takeOfflineReport());
    this.balanceNotice = game.state.balanceRev < BALANCE_REV;
    this.hasBeforeReset = saver.beforeReset() !== null;
    this.offs.push(
      game.on("offline", () => this.showWelcome(game.takeOfflineReport())),
      game.on("layerUnlocked", (id) => {
        const l = game.content.layers.find((x) => x.id === id);
        if (l) this.toast(t("ui.layerUnlocked", { layer: t(l.nameKey) }));
      }),
      game.on("achievement", (id) => {
        const a = game.content.achievements.find((x) => x.id === id);
        if (a) this.achievementToast(t(a.nameKey));
      }),
      game.on("feverSpawn", () => this.toast(t("ui.fever.spawn"))),
      game.on("catFind", (n) => this.toast(t("ui.cat.found", { n: formatCount(Number(n)) }))),
      game.on("catPoints", (n) => this.toast(t("ui.cat.pointGot", { n: Number(n) }))),
      game.on("seasonOre", (id) =>
        this.toast(t("ui.extras.season.found", { name: t(`seasonOre.${String(id)}`) })),
      ),
      map.onCameraChange((cam, v) => {
        this.camera = { x: cam.x, y: cam.y, zoom: cam.zoom, viewW: v.w, viewH: v.h };
      }),
      map.onMachineHover((h) => {
        this.machineHover = h;
      }),
    );
    if (typeof globalThis.matchMedia === "function") {
      const mq = globalThis.matchMedia(MOBILE_QUERY);
      const sync = () => {
        this.mobile = mq.matches;
        map.setInsetRight(mq.matches ? 0 : MAP_INSET_RIGHT);
      };
      sync();
      mq.addEventListener("change", sync);
      this.offs.push(() => mq.removeEventListener("change", sync));
    }
    // タブが隠れているあいだは作り直さない（戻ったら次の回で追いつく）。作り直しの例外は記録して、
    // 次の回でまた試す（HUD の不具合でゲームのループは止まらない：ループとは別のタイマー）
    const logError = logFirstErrorPerStage();
    this.timer = setInterval(() => {
      if (pageHidden()) return;
      try {
        this.refresh();
      } catch (err) {
        logError("hud", err);
      }
    }, REFRESH_MS);
  }

  /** ショップで開いているタブ。変えたらすぐに作り直す（そのタブの行だけを作るので）。 */
  get shopTab(): ShopTab {
    return this.#shopTab;
  }

  set shopTab(tab: ShopTab) {
    if (tab === this.#shopTab) return;
    this.#shopTab = tab;
    this.refresh();
  }

  refresh(): void {
    this.now = Date.now();
    this.view = buildView(this.game, this.placeLayer, this.buyAmount, this.#shopTab);
    this.saveStatus = this.getSaveStatus();
    if (this.toasts.some((x) => x.until <= this.now)) {
      this.toasts = this.toasts.filter((x) => x.until > this.now);
    }
  }

  setPlaceLayer(id: string): void {
    this.placeLayer = id;
    this.refresh();
  }

  setBuyAmount(amount: BuyAmount): void {
    this.buyAmount = amount;
    saveBuyAmount(amount);
    this.refresh();
  }

  setRateUnit(unit: RateUnit): void {
    setRateUnit(unit);
    saveRateUnit(unit);
    this.refresh();
  }

  setShowNumbers(show: boolean): void {
    this.showNumbers = show;
    saveMapNumbers(show);
    this.map.setNumbers(show);
  }

  openShopTab(tab: ShopTab): void {
    this.shopTab = tab;
    this.shopOpen = true;
  }

  relocate(): number {
    // 移転の前の工場をスナップショットに残す（戻したくなったとき用）
    this.saver.snapshotNow();
    const n = this.act((g) => g.relocate());
    // 移転後の工場を本体に書く（スナップショットのほうが新しいまま残らないように）
    if (n > 0) this.saver.saveNow();
    return n;
  }

  act<T>(f: (g: Game) => T): T {
    const r = f(this.game);
    this.refresh();
    return r;
  }

  private showWelcome(rep: OfflineReport | null): void {
    if (rep && rep.elapsedMs >= WELCOME_MIN_MS && rep.appliedMs > 0) this.welcome = rep;
  }

  dismissWelcome(): void {
    this.welcome = null;
  }

  toast(text: string): void {
    const now = Date.now();
    this.push({ id: this.nextToast++, text, until: now + TOAST_MS });
  }

  private push(toast: Toast): void {
    this.toasts = [...this.toasts, toast].slice(-MAX_TOASTS);
  }

  /** 実績のお知らせ。まだ出ているものがあれば「実績を3つ達成！」のように 1 つにまとめる。 */
  private achievementToast(name: string): void {
    const now = Date.now();
    const cur = this.toasts.find((x) => x.kind === "achievement" && x.until > now);
    if (!cur) {
      this.push({
        id: this.nextToast++,
        text: t("ui.achievementGot", { name, pct: achievementPct(1) }),
        until: now + TOAST_MS,
        kind: "achievement",
        names: [name],
      });
      return;
    }
    const names = [...(cur.names ?? []), name];
    const rest = names.length - TOAST_NAMES;
    const merged: Toast = {
      ...cur,
      names,
      text: t("ui.achievementsGot", { n: names.length, pct: achievementPct(names.length) }),
      detail:
        names.slice(0, TOAST_NAMES).join("・") +
        (rest > 0 ? ` ${t("ui.toast.more", { n: rest })}` : ""),
      until: now + TOAST_MS,
    };
    this.toasts = this.toasts.map((x) => (x === cur ? merged : x));
  }

  exportText(): string {
    return toShareText(this.game.state, Date.now());
  }

  downloadSave(): void {
    downloadSaveFile(this.game.state);
  }

  importSave(text: string): ImportOutcome {
    if (!this.canSave) return { ok: false, message: t("ui.otherTab") };
    const r = importText(text);
    if (!r.ok) {
      return {
        ok: false,
        message: t("ui.import.error", { reason: t(`ui.import.reason.${r.reason}`) }),
      };
    }
    // 読み込む前の状態をスナップショットに残す（別のタブが書いていたら読み込まない）
    if (!this.saver.snapshotNow()) return { ok: false, message: t("ui.otherTab") };
    this.game.replaceState(r.state);
    this.balanceNotice = r.state.balanceRev < BALANCE_REV;
    this.saver.saveNow();
    this.refresh();
    this.toast(t("ui.import.done"));
    return { ok: true };
  }

  dismissBalanceNotice(): void {
    this.markBalanceRead();
    this.saver.saveNow();
  }

  private markBalanceRead(): void {
    this.balanceNotice = false;
    if (this.game.state.balanceRev < BALANCE_REV) this.game.state.balanceRev = BALANCE_REV;
  }

  askReset(): void {
    if (this.balanceNotice) this.dismissBalanceNotice();
    const earlier = this.saver.beforeReset();
    this.resetKeepsEarlier = !!earlier && slotIsAhead(earlier.state, this.game.state);
    this.resetConfirm = true;
  }

  cancelReset(): void {
    this.resetConfirm = false;
  }

  startOver(): boolean {
    this.resetConfirm = false;
    if (!this.canSave) return false;
    // いまの工場を「はじめから」の前の工場として残す（間引かれない。「やり直す前の工場に戻す」で戻せる）。
    // 残せなければ（別のタブが書いていた・保存できない）やり直さない
    const kept = this.saver.keepBeforeReset();
    if (kept === "otherTab" || kept === "failed") {
      this.refresh();
      this.toast(kept === "otherTab" ? t("ui.otherTab") : t("ui.reset.keepFailed"));
      return false;
    }
    this.hasBeforeReset = true;
    this.saver.snapshotNow();
    this.game.replaceState(newGame(Date.now()));
    // 前の工場の「おかえり」は新しいゲームには関係ない
    this.welcome = null;
    // はじめからの人には 1 台ずつの値段を見せる（案内のドリルの行が「×100」で押せない、とならないように）
    this.buyAmount = 1;
    saveBuyAmount(1);
    this.map.jumpToFrontier();
    this.balanceNotice = false;
    this.saver.saveNow();
    this.refresh();
    this.toast(t("ui.reset.done"));
    return true;
  }

  askRestore(): void {
    this.restoreConfirm = true;
  }

  cancelRestore(): void {
    this.restoreConfirm = false;
  }

  restoreBeforeReset(): boolean {
    this.restoreConfirm = false;
    if (!this.canSave) return false;
    const kept = this.saver.beforeReset();
    if (!kept) {
      this.hasBeforeReset = false;
      return false;
    }
    // いまの工場はスナップショットへ（別のタブが書いていたら戻さない）
    if (!this.saver.snapshotNow()) {
      this.refresh();
      this.toast(t("ui.otherTab"));
      return false;
    }
    this.game.replaceState(kept.state);
    this.welcome = null;
    this.map.jumpToFrontier();
    this.balanceNotice = kept.state.balanceRev < BALANCE_REV;
    this.saver.saveNow();
    this.refresh();
    this.toast(t("ui.restore.done"));
    return true;
  }

  hideGuide(): void {
    this.act((g) => g.setGuideHidden(true));
    this.saver.saveNow();
  }

  showGuide(): void {
    this.act((g) => g.setGuideHidden(false));
    this.saver.saveNow();
  }

  destroy(): void {
    clearInterval(this.timer);
    for (const off of this.offs.splice(0)) off();
  }
}

/** HUD の状態。$state を 10Hz で更新する。 */
export function createHud(
  game: Game,
  map: MapView,
  saver: HudSaver,
  getSaveStatus: () => SaveStatus | null,
): HudModel {
  return new Hud(game, map, saver, getSaveStatus);
}

/** ダイアログを開いたら、下部の最初のボタン（やめる・コピー）へフォーカスを移す。 */
export function focusDialog(node: HTMLElement): void {
  const buttons = node.querySelectorAll<HTMLButtonElement>(".buttons button");
  (buttons[0] ?? node.querySelector("button"))?.focus();
}
