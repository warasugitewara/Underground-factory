// ショップの「地底」タブと効果チップに出す、あとで足した3つの仕組み（地底のワーム C6・季節の鉱石 C13・
// 部品と自動クラフト I6）の表示（純粋。DOM に触らない）。hud-view.ts の buildView から呼ぶ。
import { BALANCE, t } from "../content";
import type { Content, SeasonDef } from "../content";
import {
  canBuyPartUpgrade,
  craftOpen,
  craftRate,
  planCraft,
  workshopCost,
  type CraftPlan,
} from "../core/craft";
import { isUnlocked } from "../core/dig";
import { formatCount, formatJa } from "../core/numbers";
import { partUpgradeGain } from "../core/purchase-gain";
import type { Rates } from "../core/rates";
import { activeSeason, seasonAt, seasonFound, seasonOreCount } from "../core/season";
import type { GameState } from "../core/types";
import { canOpenNest, wormReward, wormSuck, wormsReward } from "../core/worm";
import type { Chip } from "./chips";
import { gainEffect, waitText, type RowEffect } from "./gain-text";
import { moneyText, nameOf } from "./text";

const pct = (x: number) => Math.round(x * 100);

/** 押すもの（値段つき）。 */
export interface ExtrasButton {
  text: string;
  affordable: boolean;
  wait?: string;
}

export interface WormView {
  desc: string;
  /** まだ深さが足りない（巣穴を開けられない）なら、その説明。 */
  locked: string | null;
  /** 巣穴を開けるボタン（開けたあとは null）。 */
  open: ExtrasButton | null;
  nest: boolean;
  calling: boolean;
  count: string;
  /** 全部倒すボタンの文（ワームがいなければ null）。 */
  popAll: string | null;
  list: { id: number; golden: boolean; text: string }[];
}

export interface SeasonOreView {
  id: string;
  name: string;
  found: boolean;
}
export interface SeasonView {
  desc: string;
  locked: string | null;
  /** いまの季節（または次の季節）の一行。 */
  now: string;
  /** いまの季節の id（季節でなければ null）。 */
  active: string | null;
  progress: string | null;
  bonus: string;
  seasons: { id: string; name: string; found: number; ores: SeasonOreView[] }[];
}

export interface PartView {
  id: string;
  name: string;
  desc: string;
  on: boolean;
  stock: string;
  /** その層の延べ棒がまだ作れない（層に着いていない）なら、その説明。 */
  note: string | null;
}
export interface PartUpgradeRow {
  id: string;
  name: string;
  desc: string;
  costText: string;
  affordable: boolean;
  effect?: RowEffect;
}
export interface CraftView {
  desc: string;
  locked: string | null;
  /** 工房のレベルの一行（建てる前は null）。 */
  level: string | null;
  /** 建てる・上げるボタン（いちばん上なら null）。 */
  build: ExtrasButton | null;
  parts: PartView[];
  /** 部品に回している延べ棒のお金（作っていなければ null）。 */
  cost: string | null;
  upgrades: PartUpgradeRow[];
  upgradesOwned: number;
}

export interface ExtrasView {
  worm: WormView;
  season: SeasonView;
  craft: CraftView;
}

/** 「地底」タブを出すか：どれかが使えるようになったら（季節の深さに着いた、またはもう使っている）。 */
export function extrasUnlocked(s: GameState): boolean {
  return (
    s.depth >= BALANCE.season.depth ||
    s.worms.nest ||
    s.craft.level > 0 ||
    s.seasons.found.length > 0
  );
}

/** 工房が1秒に作る予定（工房が無い・何も作っていなければ null）。 */
function craftPlan(s: GameState, c: Content, r: Rates): CraftPlan | null {
  return s.craft.level > 0 && s.craft.make.length > 0 ? planCraft(s, c, r, 1) : null;
}

/** 1秒あたり、ワームが吸う分と部品に回す延べ棒の分を引いた収入（HUD の「+◯/秒」）。 */
export function netMoneyPerSec(s: GameState, c: Content, r: Rates): number {
  const gain = r.moneyPerSec - (craftPlan(s, c, r)?.cost ?? 0);
  return gain * (1 - wormSuck(s));
}

/** 月日の表示（12月25日）。 */
const monthDay = ([m, d]: [number, number]) => `${m}月${d}日`;

/** now のあとで最初に始まる季節（いまは季節でないとき）。 */
function nextSeason(c: Content, now: number): SeasonDef | null {
  const date = new Date(now);
  for (let i = 1; i <= 366; i++) {
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate() + i, 12);
    const def = seasonAt(c, day.getTime());
    if (def) return def;
  }
  return null;
}

/** いまの季節（季節でなければ次の季節）の一行。 */
function seasonLine(c: Content, now: number): string {
  const today = seasonAt(c, now);
  if (today) {
    return t("ui.extras.season.now", { season: t(today.nameKey), until: monthDay(today.to) });
  }
  const next = nextSeason(c, now);
  if (!next) return "";
  return t("ui.extras.season.none", { season: t(next.nameKey), from: monthDay(next.from) });
}

function wormView(s: GameState): WormView {
  const w = s.worms;
  const { suck, returnBase, returnMax, max, nestCost, depth } = BALANCE.worm;
  const total = wormsReward(s);
  return {
    desc: t("ui.extras.worm.desc", { suck: pct(suck), base: returnBase, max: returnMax }),
    locked: canOpenNest(s) || w.nest ? null : t("ui.extras.worm.locked", { depth }),
    open:
      w.nest || !canOpenNest(s)
        ? null
        : {
            text: t("ui.extras.worm.open", { cost: moneyText(nestCost) }),
            affordable: s.money >= nestCost,
          },
    nest: w.nest,
    calling: w.calling,
    count: t("ui.extras.worm.count", { n: w.list.length, max, pct: pct(wormSuck(s)) }),
    popAll: w.list.length > 0 ? t("ui.extras.worm.popAll", { money: moneyText(total) }) : null,
    list: w.list.map((x) => ({
      id: x.id,
      golden: x.golden,
      text: t("ui.extras.worm.pop", { money: moneyText(wormReward(s, x)) }),
    })),
  };
}

function seasonView(s: GameState, c: Content): SeasonView {
  const { depth, oreEvery, oreBonus } = BALANCE.season;
  const active = activeSeason(s, c);
  const left = active && seasonFound(s, active) < active.ores.length;
  const n = seasonOreCount(s, c);
  return {
    desc: t("ui.extras.season.desc", { every: oreEvery, pct: pct(oreBonus) }),
    locked: s.depth >= depth ? null : t("ui.extras.season.locked", { depth }),
    now: seasonLine(c, s.now),
    active: active?.id ?? null,
    progress: left
      ? t("ui.extras.season.progress", { n: Math.max(1, oreEvery - s.seasons.progress) })
      : null,
    bonus: t("ui.extras.season.bonus", { n, pct: pct(oreBonus * n) }),
    seasons: c.seasons.map((d) => ({
      id: d.id,
      name: t(d.nameKey),
      found: seasonFound(s, d),
      ores: d.ores.map((id) => ({
        id,
        name: t(`seasonOre.${id}`),
        found: s.seasons.found.includes(id),
      })),
    })),
  };
}

/** 工房を建てる・上げるボタン（いちばん上なら null）。 */
function workshopButton(s: GameState, r: Rates): ExtrasButton | null {
  const { level } = s.craft;
  const cost = workshopCost(level);
  if (cost === null) return null;
  const wait = waitText(cost, s.money, r.moneyPerSec);
  return {
    text: t(level === 0 ? "ui.extras.craft.build" : "ui.extras.craft.levelUp", {
      cost: moneyText(cost),
    }),
    affordable: s.money >= cost,
    ...(wait ? { wait } : {}),
  };
}

/** 部品の一覧（作るかどうか・持っている数・1秒に増える数）。 */
function partRows(s: GameState, c: Content, r: Rates, plan: CraftPlan | null): PartView[] {
  const reached = new Set(r.lines.map((l) => l.layer));
  return c.parts.map((p) => ({
    id: p.id,
    name: t(p.nameKey),
    desc: t(p.descKey),
    on: s.craft.make.includes(p.id),
    stock: t("ui.extras.craft.stock", {
      n: formatCount(s.craft.stock[p.id] ?? 0),
      perSec: formatJa(Math.max(0, plan?.delta[p.id] ?? 0)),
    }),
    note: reached.has(p.layer)
      ? null
      : t("ui.extras.craft.noIngot", { layer: nameOf(c.layers, p.layer) }),
  }));
}

/** 部品で作る強化のうち、持っていなくて解放済みのもの。値段は部品とお金「歯車10・回路5・1.2万 G」。 */
function partUpgradeRows(s: GameState, c: Content): PartUpgradeRow[] {
  return c.partUpgrades
    .filter((u) => !s.craft.upgrades.includes(u.id) && isUnlocked(u.unlock, s))
    .map((u) => {
      const parts = Object.entries(u.parts)
        .map(([id, n]) => `${nameOf(c.parts, id)}${formatCount(n)}`)
        .join("・");
      const effect = gainEffect(partUpgradeGain(s, c, u.id), c);
      return {
        id: u.id,
        name: t(u.nameKey),
        desc: t(u.descKey),
        costText: t("ui.extras.craft.need", { parts, money: moneyText(u.cost) }),
        affordable: canBuyPartUpgrade(s, u),
        ...(effect ? { effect } : {}),
      };
    });
}

function craftView(s: GameState, c: Content, r: Rates): CraftView {
  const { level, upgrades } = s.craft;
  const built = level > 0;
  const open = built || craftOpen(s);
  const plan = craftPlan(s, c, r);
  return {
    desc: t("ui.extras.craft.desc"),
    locked: open ? null : t("ui.extras.craft.locked", { depth: BALANCE.craft.depth }),
    level: built ? t("ui.extras.craft.level", { level, rate: formatJa(craftRate(level)) }) : null,
    build: open ? workshopButton(s, r) : null,
    parts: built ? partRows(s, c, r, plan) : [],
    cost: plan && plan.cost > 0 ? t("ui.extras.craft.cost", { money: moneyText(plan.cost) }) : null,
    upgrades: built ? partUpgradeRows(s, c) : [],
    upgradesOwned: upgrades.length,
  };
}

/** 「地底」タブの中身。 */
export function extrasView(s: GameState, c: Content, r: Rates): ExtrasView {
  return { worm: wormView(s), season: seasonView(s, c), craft: craftView(s, c, r) };
}

/** 効果チップ：ワームがいるとき（吸っている分）と、季節のあいだ（季節の名前といつまで）。 */
export function extraChips(s: GameState, c: Content): Chip[] {
  const out: Chip[] = [];
  const season = activeSeason(s, c);
  if (season) {
    out.push({
      key: "season",
      label: t("ui.chip.season", { season: t(season.nameKey), until: monthDay(season.to) }),
      tone: "fever",
    });
  }
  if (s.worms.list.length > 0) {
    out.push({
      key: "worms",
      label: t("ui.chip.worms", { n: s.worms.list.length, pct: pct(wormSuck(s)) }),
      tone: "warn",
    });
  }
  return out;
}
