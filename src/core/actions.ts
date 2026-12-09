import type { Content, MachineDef } from "../content";
import { advanceDepth, isUnlocked, unlockedLayers } from "./dig";
import { computeRates } from "./rates";
import type { GameState } from "./types";

export interface ClickResult {
  money: number;
  meters: number;
  newLayers: string[];
}

export function click(s: GameState, c: Content): ClickResult {
  const r = computeRates(s, c);
  const money = Number.isFinite(r.clickMoney) ? r.clickMoney : 0;
  const before = s.depth;
  s.stats.clicks++;
  s.money += money;
  s.earnedThisRun += money;
  s.earnedAllTime += money;
  const newLayers = advanceDepth(s, c, r.clickPower);
  return { money, meters: s.depth - before, newLayers };
}

export function machineCost(def: MachineDef, owned: number): number {
  return Math.floor(def.baseCost * def.costGrowth ** owned);
}

export function ownedCount(s: GameState, type: string): number {
  let n = 0;
  for (const m of s.machines) if (m.type === type) n++;
  return n;
}

export function buyMachine(s: GameState, c: Content, type: string, layer: string): boolean {
  const def = c.machines.find((m) => m.id === type);
  if (!def || !isUnlocked(def.unlock, s)) return false;
  if (def.placement === "layer") {
    if (!unlockedLayers(s, c).some((l) => l.id === layer)) return false;
  } else if (layer !== def.placement) return false;
  const cost = machineCost(def, ownedCount(s, type));
  if (!(s.money >= cost)) return false;
  const stageOf = new Map(c.machines.map((m) => [m.id, m.stage]));
  const slot = s.machines.filter(
    (m) => m.layer === layer && stageOf.get(m.type) === def.stage,
  ).length;
  s.money -= cost;
  s.machines.push({ id: s.nextMachineId++, type, layer, slot });
  return true;
}

export function buyUpgrade(s: GameState, c: Content, id: string): boolean {
  const def = c.upgrades.find((u) => u.id === id);
  if (!def || s.upgrades.includes(id) || !isUnlocked(def.unlock, s)) return false;
  if (!(s.money >= def.cost)) return false;
  s.money -= def.cost;
  s.upgrades.push(id);
  return true;
}

export function machineLevelCost(level: number): number {
  return level + 1;
}

export function levelMachine(s: GameState, type: string): boolean {
  if (ownedCount(s, type) < 1) return false;
  const level = s.machineLevels[type] ?? 0;
  const cost = machineLevelCost(level);
  if (!(s.cat.points >= cost)) return false;
  s.cat.points -= cost;
  s.machineLevels[type] = level + 1;
  return true;
}

export function buyCatUpgrade(s: GameState, c: Content, id: string): boolean {
  const def = c.catUpgrades.find((u) => u.id === id);
  if (!def || s.cat.upgrades.includes(id) || !isUnlocked(def.unlock, s)) return false;
  if (!(s.cat.points >= def.cost)) return false;
  s.cat.points -= def.cost;
  s.cat.upgrades.push(id);
  return true;
}

export function buyBlueprintUpgrade(s: GameState, c: Content, id: string): boolean {
  const def = c.blueprintUpgrades.find((u) => u.id === id);
  if (!def || s.blueprints.upgrades.includes(id) || !isUnlocked(def.unlock, s)) return false;
  if (!(s.blueprints.unspent >= def.cost)) return false;
  s.blueprints.unspent -= def.cost;
  s.blueprints.upgrades.push(id);
  return true;
}
