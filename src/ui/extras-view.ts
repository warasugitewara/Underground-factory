// ショップの「地底」タブと効果チップに出す、あとで足した3つの仕組み（地底のワーム C6・季節の鉱石 C13・
// 部品と自動クラフト I6）の表示（純粋。DOM に触らない）。hud.svelte.ts の buildView から呼ぶ。
import { BALANCE, t } from "../content";
import type { Content, SeasonDef } from "../content";
import { canBuyPartUpgrade, craftOpen, craftRate, planCraft, workshopCost } from "../core/craft";
import { isUnlocked } from "../core/dig";
import { formatCount, formatJa } from "../core/numbers";
import { partUpgradeGain } from "../core/purchase-gain";
import type { Rates } from "../core/rates";
import { activeSeason, seasonAt, seasonFound, seasonOreCount } from "../core/season";
import type { GameState } from "../core/types";
import { canOpenNest, wormReward, wormSuck, wormsReward } from "../core/worm";
import type { Chip } from "./hud.svelte";
import { gainEffect, waitText, type RowEffect } from "./shop-rows";

const money = (n: number) => t("ui.moneyValue", { n: formatCount(n) });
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

/** 1秒あたり、ワームが吸う分と部品に回す延べ棒の分を引いた収入（HUD の「+◯/秒」）。 */
export function netMoneyPerSec(s: GameState, c: Content, r: Rates): number {
  let gain = r.moneyPerSec;
  if (s.craft.level > 0 && s.craft.make.length > 0) gain -= planCraft(s, c, r, 1).cost;
  return gain * (1 - wormSuck(s));
}

/** 月日の表示（12月25日）。 */
const monthDay = ([m, d]: [number, number]) => `${m}月${d}日`;

/** now のあとで最初に始まる季節（いまの季節は除く）。 */
function nextSeason(c: Content, now: number): SeasonDef | null {
  const cur = seasonAt(c, now);
  const date = new Date(now);
  for (let i = 1; i <= 366; i++) {
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate() + i, 12);
    const def = seasonAt(c, day.getTime());
    if (def && def !== cur) return def;
  }
  return null;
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
            text: t("ui.extras.worm.open", { cost: money(nestCost) }),
            affordable: s.money >= nestCost,
          },
    nest: w.nest,
    calling: w.calling,
    count: t("ui.extras.worm.count", { n: w.list.length, max, pct: pct(wormSuck(s)) }),
    popAll: w.list.length > 0 ? t("ui.extras.worm.popAll", { money: money(total) }) : null,
    list: w.list.map((x) => ({
      id: x.id,
      golden: x.golden,
      text: t("ui.extras.worm.pop", { money: money(wormReward(s, x)) }),
    })),
  };
}

function seasonView(s: GameState, c: Content): SeasonView {
  const { depth, oreEvery, oreBonus } = BALANCE.season;
  const active = activeSeason(s, c);
  const today = seasonAt(c, s.now);
  const next = today ? null : nextSeason(c, s.now);
  let now: string;
  if (today)
    now = t("ui.extras.season.now", { season: t(today.nameKey), until: monthDay(today.to) });
  else if (next)
    now = t("ui.extras.season.none", { season: t(next.nameKey), from: monthDay(next.from) });
  else now = "";
  const left = active && seasonFound(s, active) < active.ores.length;
  const n = seasonOreCount(s, c);
  return {
    desc: t("ui.extras.season.desc", { every: oreEvery, pct: pct(oreBonus) }),
    locked: s.depth >= depth ? null : t("ui.extras.season.locked", { depth }),
    now,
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

function craftView(s: GameState, c: Content, r: Rates): CraftView {
  const cr = s.craft;
  const open = craftOpen(s) || cr.level > 0;
  const cost = workshopCost(cr.level);
  const plan = cr.level > 0 && cr.make.length > 0 ? planCraft(s, c, r, 1) : null;
  const reached = new Set(r.lines.map((l) => l.layer));
  const layerName = new Map(c.layers.map((l) => [l.id, t(l.nameKey)]));
  return {
    desc: t("ui.extras.craft.desc"),
    locked: open ? null : t("ui.extras.craft.locked", { depth: BALANCE.craft.depth }),
    level:
      cr.level > 0
        ? t("ui.extras.craft.level", { level: cr.level, rate: formatJa(craftRate(cr.level)) })
        : null,
    build:
      !open || cost === null
        ? null
        : {
            text: t(cr.level === 0 ? "ui.extras.craft.build" : "ui.extras.craft.levelUp", {
              cost: money(cost),
            }),
            affordable: s.money >= cost,
            ...(() => {
              const wait = waitText(cost, s.money, r.moneyPerSec);
              return wait ? { wait } : {};
            })(),
          },
    parts:
      cr.level > 0
        ? c.parts.map((p) => ({
            id: p.id,
            name: t(p.nameKey),
            desc: t(p.descKey),
            on: cr.make.includes(p.id),
            stock: t("ui.extras.craft.stock", {
              n: formatCount(cr.stock[p.id] ?? 0),
              perSec: formatJa(Math.max(0, plan?.delta[p.id] ?? 0)),
            }),
            note: reached.has(p.layer)
              ? null
              : t("ui.extras.craft.noIngot", { layer: layerName.get(p.layer) ?? p.layer }),
          }))
        : [],
    cost: plan && plan.cost > 0 ? t("ui.extras.craft.cost", { money: money(plan.cost) }) : null,
    upgrades:
      cr.level > 0
        ? c.partUpgrades
            .filter((u) => !cr.upgrades.includes(u.id) && isUnlocked(u.unlock, s))
            .map((u) => {
              const need = Object.entries(u.parts)
                .map(([id, n]) => {
                  const def = c.parts.find((p) => p.id === id);
                  return `${def ? t(def.nameKey) : id}${formatCount(n)}`;
                })
                .join("・");
              const effect = gainEffect(partUpgradeGain(s, c, u.id), c);
              return {
                id: u.id,
                name: t(u.nameKey),
                desc: t(u.descKey),
                costText: t("ui.extras.craft.need", { parts: need, money: money(u.cost) }),
                affordable: canBuyPartUpgrade(s, u),
                ...(effect ? { effect } : {}),
              };
            })
        : [],
    upgradesOwned: cr.upgrades.length,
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
