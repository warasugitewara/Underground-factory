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
  const { owned, costMul } = priceBasis(s, c, def, layer);
  return machineCost(def, owned, costMul);
}

/** 値段を決める台数と倍率（machinePrice の中身。まとめ買いで k 台目は owned + k）。 */
function priceBasis(s: GameState, c: Content, def: MachineDef, layer: string) {
  if (def.placement !== "layer") return { owned: ownedCount(s, def.id), costMul: 1 };
  const costMul = c.layers.find((l) => l.id === layer)?.costMul ?? 1;
  return { owned: ownedCount(s, def.id, layer), costMul };
}

/** まとめ買いの数。'max' は買えるだけ（MAX_BULK まで）。 */
export type BuyAmount = 1 | 10 | 100 | "max";
/** 一度にまとめて買える上限（「最大」でお金が尽きないときの止め）。 */
export const MAX_BULK = 1_000;

export interface BulkQuote {
  /** 買う台数（'max' で1台も買えないときは 1）。 */
  count: number;
  /** count 台の合計の値段。 */
  total: number;
  /** count 台ぶん、いまのお金で払えるか。 */
  affordable: boolean;
}

/**
 * def を layer に amount 台（整数。'max' は買えるだけ）置くときの見積もり（お金だけを見る。置けるかどうかは buyMachines が見る）。
 * 1台ずつ買ったときと同じ順に値段を足し、同じ比べ方で払えるかを決める。
 * 'max' で1台も買えなければ、1台の値段を払えないものとして返す。
 */
export function bulkQuote(
  s: GameState,
  c: Content,
  def: MachineDef,
  layer: string,
  amount: number | "max",
): BulkQuote {
  const { owned, costMul } = priceBasis(s, c, def, layer);
  const limit = amount === "max" ? MAX_BULK : amount;
  let money = s.money;
  let total = 0;
  let paid = 0;
  for (let k = 0; k < limit; k++) {
    const cost = machineCost(def, owned + k, costMul);
    // 値段は台数とともに上がるので、一度払えなければその先も払えない
    if (money >= cost) {
      money -= cost;
      paid++;
    } else if (amount === "max") break;
    total += cost;
  }
  if (amount !== "max") return { count: amount, total, affordable: paid === amount };
  if (paid > 0) return { count: paid, total, affordable: true };
  return { count: 1, total: machineCost(def, owned, costMul), affordable: false };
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

/**
 * type を layer に n 台まとめて買う（1つの操作）。n 台ぶん払えるときだけ買い、買った台数を返す
 * （払えない・置けないときは 0 で、何も変えない）。結果は buyMachine を n 回続けたのと同じ。
 */
export function buyMachines(
  s: GameState,
  c: Content,
  type: string,
  layer: string,
  n: number,
): number {
  if (!Number.isInteger(n) || n < 1 || n > MAX_BULK) return 0;
  const def = c.machines.find((m) => m.id === type);
  if (!def || !bulkQuote(s, c, def, layer, n).affordable) return 0;
  let bought = 0;
  while (bought < n && buyMachine(s, c, type, layer)) bought++;
  return bought;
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
