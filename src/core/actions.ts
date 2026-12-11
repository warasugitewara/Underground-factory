import type { Content, MachineDef } from "../content";
import { advanceDepth, isUnlocked, unlockedLayers } from "./dig";
import { BALANCE } from "../content/balance";
import { countOf, stageCountAt, tierCountsAt } from "./machine-index";
import { computeRates } from "./rates";
import { tierOf, type MergeTier } from "./tier";
import type { GameState, MachineInstance } from "./types";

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

/**
 * 種類 type の所持数（台数分：改良型は10台、上位型は100台と数える）。layer を渡すとその層
 * （または 'surface' / 'frontier'）に置いた分だけ。
 */
export function ownedCount(s: GameState, type: string, layer?: string): number {
  return countOf(s, type, layer);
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
  // 置き場の中で同じ工程の何台目か（索引から数える。1台ずつ全部をなめない）
  const slot = stageCountAt(s, c, layer, def.stage);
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

/** 層（または地上・最前線）の置き場：層に置く機械は layer、それ以外は機械の置き場。 */
const placeOf = (def: MachineDef, layer: string) =>
  def.placement === "layer" ? layer : def.placement;

/**
 * 置き場 layer の type を、tier にまとめられる組の数（tier 2：ティア1の10台ずつ、tier 3：改良型10台ずつ）。
 * 猫の機械はまとめない。機械の一覧はなめない（索引から数える）。
 */
export function mergeGroups(
  s: GameState,
  c: Content,
  type: string,
  layer: string,
  tier: MergeTier,
): number {
  const def = c.machines.find((m) => m.id === type);
  if (!def || def.stage === "cat") return 0;
  const counts = tierCountsAt(s, type, placeOf(def, layer));
  return Math.floor(counts[tier - 2]! / BALANCE.tierSize);
}

/**
 * 1組まとめる値段：その置き場で次の1台の値段（台数分で決まる。まとめても安くならない）の
 * tierMergeCost 倍（改良型 2倍、上位型 20倍）。まとめても台数分は変わらないので、何組まとめても1組の値段は同じ。
 */
export function mergeCost(
  s: GameState,
  c: Content,
  def: MachineDef,
  layer: string,
  tier: MergeTier,
): number {
  return BALANCE.tierMergeCost[tier] * machinePrice(s, c, def, placeOf(def, layer));
}

export interface MergeQuote {
  /** まとめる組の数（まとめられる組が無いときや、1組も払えないときは 1）。 */
  count: number;
  /** count 組の合計の値段。 */
  total: number;
  /** count 組、まとめられる組があって、いまのお金で払えるか。 */
  affordable: boolean;
  /** いまの置き場でまとめられる組の数。 */
  groups: number;
}

/**
 * def の機械を置き場 layer で tier に amount 組まとめるときの見積もり。組の数は、まとめられる組の数と
 * 払えるお金で減らす（×10 で3組しか無ければ3組、2組分のお金しかなければ2組）。1組も払えなければ
 * 1組の値段を払えないものとして返す。
 */
export function mergeQuote(
  s: GameState,
  c: Content,
  def: MachineDef,
  layer: string,
  tier: MergeTier,
  amount: BuyAmount,
): MergeQuote {
  const groups = mergeGroups(s, c, def.id, layer, tier);
  const cost = mergeCost(s, c, def, layer, tier);
  const want = Math.min(groups, amount === "max" ? MAX_BULK : amount);
  let n = cost > 0 ? Math.min(want, Math.floor(s.money / cost)) : want;
  while (n > 0 && !(s.money >= n * cost)) n--;
  if (n >= 1) return { count: n, total: n * cost, affordable: true, groups };
  return { count: 1, total: cost, affordable: false, groups };
}

/**
 * 置き場 layer の type を tier に n 組まとめる（1つの操作）。n 組まとめられて払えるときだけまとめ、
 * まとめた組の数を返す（できないときは 0 で、何も変えない）。まとめるのはそのティアの機械のうち slot の
 * 小さいものから10台ずつ。まとめた機械は組のいちばん小さい slot を持ち、新しい id をもらう。
 * 機械の一覧は新しい配列に差し替える（台数の索引は作り直される：machineIndex）。
 */
export function mergeMachines(
  s: GameState,
  c: Content,
  type: string,
  layer: string,
  tier: MergeTier,
  n: number,
): number {
  if (!Number.isInteger(n) || n < 1 || n > MAX_BULK) return 0;
  const def = c.machines.find((m) => m.id === type);
  if (!def || def.stage === "cat" || (tier !== 2 && tier !== 3)) return 0;
  const place = placeOf(def, layer);
  if (mergeGroups(s, c, type, place, tier) < n) return 0;
  const total = n * mergeCost(s, c, def, place, tier);
  if (!(s.money >= total)) return 0;
  const from = tier - 1;
  const size = BALANCE.tierSize;
  const parts = s.machines
    .filter((m) => m.type === type && m.layer === place && tierOf(m) === from)
    .sort((a, b) => a.slot - b.slot || a.id - b.id)
    .slice(0, n * size);
  const gone = new Set(parts);
  const merged: MachineInstance[] = [];
  for (let g = 0; g < n; g++) {
    const group = parts.slice(g * size, (g + 1) * size);
    merged.push({
      id: s.nextMachineId++,
      type,
      layer: place,
      slot: Math.min(...group.map((m) => m.slot)),
      tier,
    });
  }
  s.money -= total;
  s.machines = [...s.machines.filter((m) => !gone.has(m)), ...merged];
  return n;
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
