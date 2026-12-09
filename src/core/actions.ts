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

export function machineCost(def: MachineDef, owned: number, costMul = 1): number {
  return Math.floor(def.baseCost * costMul * def.costGrowth ** owned);
}

/** 種類 type の所持数。layer を渡すとその層（または 'surface' / 'frontier'）に置いた分だけ。 */
export function ownedCount(s: GameState, type: string, layer?: string): number {
  let n = 0;
  for (const m of s.machines)
    if (m.type === type && (layer === undefined || m.layer === layer)) n++;
  return n;
}

/**
 * 層 layer に置くときの値段。層に置く機械は「その層に置いた台数」と層の costMul で決まる
 * （深い層ほど高いが、浅い層の台数では値上がりしない）。地上・最前線の機械は全体の台数だけで決まる。
 */
export function machinePrice(s: GameState, c: Content, def: MachineDef, layer: string): number {
  if (def.placement !== "layer") return machineCost(def, ownedCount(s, def.id));
  const costMul = c.layers.find((l) => l.id === layer)?.costMul ?? 1;
  return machineCost(def, ownedCount(s, def.id, layer), costMul);
}

/**
 * def を layer（層 id か 'surface' / 'frontier'）に置ける種類か。層が開いているかは見ない。
 * homeLayer のある機械はその層にだけ置ける（前のセーブで他の層に置いたものはそのまま動く）。
 */
export function canPlace(def: MachineDef, layer: string): boolean {
  if (def.placement !== "layer") return layer === def.placement;
  return def.homeLayer === undefined || def.homeLayer === layer;
}

export function buyMachine(s: GameState, c: Content, type: string, layer: string): boolean {
  const def = c.machines.find((m) => m.id === type);
  if (!def || !isUnlocked(def.unlock, s) || !canPlace(def, layer)) return false;
  if (def.placement === "layer" && !unlockedLayers(s, c).some((l) => l.id === layer)) {
    return false;
  }
  const cost = machinePrice(s, c, def, layer);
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
