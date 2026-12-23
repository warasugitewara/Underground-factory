// 部品と自動クラフト（I6、AE2 のパターンと自動クラフトから）。工房が延べ棒（インゴット）から部品を作る。
// 作る部品を選んでおくと、工房の速さの範囲で作り続ける（留守中も）。上の部品に要る下の部品が足りなければ、
// その場で下の部品から作る（自動クラフト）。使った延べ棒は売らないので、そのぶん収入が減る。
// 部品はお金と一緒に「部品の強化」を買うのに使う。
import { BALANCE, byId } from "../content";
import type { Content, PartDef, PartUpgradeDef } from "../content";
import { isUnlocked } from "./dig";
import { newCraft } from "./state";
import type { Rates } from "./rates";
import type { GameState } from "./types";

/** 工房が1秒に作れる回数。 */
export function craftRate(level: number): number {
  return Math.max(0, level) * BALANCE.craft.ratePerLevel;
}

/** 工房をいまのレベルから1つ上げる値段（いちばん上なら null）。 */
export function workshopCost(level: number): number | null {
  if (level >= BALANCE.craft.maxLevel) return null;
  return BALANCE.craft.levelCost * BALANCE.craft.levelCostGrowth ** level;
}

/** 工房を建てられる（上げられる）深さか。 */
export function craftOpen(s: GameState): boolean {
  return s.depth >= BALANCE.craft.depth;
}

/** 工房を建てる・1つ上げる。はじめて建てたら歯車から作り始める。 */
export function buyWorkshop(s: GameState, c: Content): boolean {
  const cost = workshopCost(s.craft.level);
  if (cost === null || !craftOpen(s) || s.money < cost) return false;
  s.money -= cost;
  s.craft.level += 1;
  if (s.craft.level === 1 && s.craft.make.length === 0 && c.parts[0])
    s.craft.make = [c.parts[0].id];
  return true;
}

/** 部品 part を作る・止める（無料）。 */
export function setCraft(s: GameState, c: Content, part: string, on: boolean): boolean {
  if (!c.parts.some((p) => p.id === part)) return false;
  const has = s.craft.make.includes(part);
  if (has === on) return false;
  // 並びは中身の順にそろえる（作る順が毎回同じになるように）
  const next = on ? [...s.craft.make, part] : s.craft.make.filter((x) => x !== part);
  s.craft.make = c.parts.map((p) => p.id).filter((id) => next.includes(id));
  return true;
}

/** sec 秒ぶんの作る予定。delta は持っている部品の増減、ingots は層ごとに使う延べ棒、cost はそのぶんのお金。 */
export interface CraftPlan {
  delta: Record<string, number>;
  ingots: Record<string, number>;
  crafts: number;
  cost: number;
}

interface Pool {
  avail: number;
  /** 延べ棒1個を売ったときのお金（いまのレートで）。 */
  price: number;
}

/** 層ごとに、この間に使ってよい延べ棒と、その値段（その層のラインから）。 */
function pools(c: Content, rates: Rates, sec: number): Map<string, Pool> {
  const out = new Map<string, Pool>();
  for (const line of rates.lines) {
    const def = byId(c.layers, line.layer);
    if (!def || !(line.ingot > 0)) continue;
    const base = line.ore * def.oreValue + line.ingot * def.ingotValue;
    const price = base > 0 ? (line.moneyPerSec * def.ingotValue) / base : 0;
    out.set(line.layer, { avail: line.ingot * sec * BALANCE.craft.ingotShare, price });
  }
  return out;
}

/** 1つの部品を作る段：part を x 個。使う下の部品 sub のうち fromStock 個は持っている分から出す。 */
interface Step {
  part: PartDef;
  x: number;
  sub: PartDef | undefined;
  fromStock: number;
}

/**
 * 部品 part を x 個作るのに要る段を、上の部品から順に並べる。下の部品は持っている分（stock）を先に使い、
 * 足りない分は次の段でその場で作る。
 */
function stepsFor(
  c: Content,
  part: PartDef,
  x: number,
  stock: Readonly<Record<string, number>>,
): Step[] {
  const steps: Step[] = [];
  let next: PartDef | undefined = part;
  while (next && x > 0) {
    const p: PartDef = next;
    const sub = p.sub && byId(c.parts, p.sub.part);
    const want = p.sub ? x * p.sub.n : 0;
    const fromStock = sub ? Math.min(stock[sub.id] ?? 0, want) : 0;
    steps.push({ part: p, x, sub, fromStock });
    next = sub;
    x = want - fromStock;
  }
  return steps;
}

/** steps が、作る回数 budget と層ごとの延べ棒に収まるか（計算の誤差のぶんだけ甘く見る）。 */
function fits(steps: readonly Step[], budget: number, pool: Map<string, Pool>): boolean {
  let crafts = 0;
  for (const t of steps) crafts += t.x;
  if (crafts > budget * (1 + 1e-12)) return false;
  for (const { layer } of steps.map((t) => t.part)) {
    // 同じ層の延べ棒を使う部品が続くこともあるので、層ごとに足して比べる
    let ingots = 0;
    for (const t of steps) if (t.part.layer === layer) ingots += t.x * t.part.ingots;
    if (ingots > (pool.get(layer)?.avail ?? 0) * (1 + 1e-12)) return false;
  }
  return true;
}

/** steps のとおりに作ったことにする：回数・延べ棒・持っている下の部品を使う。 */
function consume(
  steps: readonly Step[],
  stock: Record<string, number>,
  pool: Map<string, Pool>,
  plan: CraftPlan,
): void {
  for (const { part, x, sub, fromStock } of steps) {
    plan.crafts += x;
    const used = x * part.ingots;
    const pl = pool.get(part.layer);
    if (pl) {
      pl.avail = Math.max(0, pl.avail - used);
      plan.cost += used * pl.price;
    }
    plan.ingots[part.layer] = (plan.ingots[part.layer] ?? 0) + used;
    if (!sub) continue;
    stock[sub.id] = (stock[sub.id] ?? 0) - fromStock;
    plan.delta[sub.id] = (plan.delta[sub.id] ?? 0) - fromStock;
  }
}

/** ok が成り立ついちばん大きい数（0 から max まで。大きいほど成り立ちにくいものを、2分して探す）。 */
function largest(max: number, ok: (x: number) => boolean): number {
  if (ok(max)) return max;
  let lo = 0;
  let hi = max;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/**
 * sec 秒ぶんに作れるものを決める（状態は変えない）。工房の回数は、作っている部品で同じだけ分ける。
 * 上の部品から順に、回数と延べ棒の範囲でできるだけ多く作る（端数の個数もそのまま持つ）。
 */
export function planCraft(s: GameState, c: Content, rates: Rates, sec: number): CraftPlan {
  const plan: CraftPlan = { delta: {}, ingots: {}, crafts: 0, cost: 0 };
  const making = c.parts.filter((p) => s.craft.make.includes(p.id));
  const budget = craftRate(s.craft.level) * sec;
  if (making.length === 0 || !(budget > 0)) return plan;
  const stock = { ...s.craft.stock };
  const pool = pools(c, rates, sec);
  const share = budget / making.length;
  for (const p of [...making].reverse()) {
    const x = largest(share, (n) => fits(stepsFor(c, p, n, stock), share, pool));
    if (!(x > 0)) continue;
    consume(stepsFor(c, p, x, stock), stock, pool, plan);
    stock[p.id] = (stock[p.id] ?? 0) + x;
    plan.delta[p.id] = (plan.delta[p.id] ?? 0) + x;
  }
  return plan;
}

/**
 * sec 秒ぶん作る（ティック・留守中）。使った延べ棒のお金（売らなかった分）を返すので、呼び出し側は
 * 収入からこれを引く。工房が無い・何も作っていなければ 0。
 */
export function runCraft(s: GameState, c: Content, rates: Rates, sec: number): number {
  if (s.craft.level <= 0 || s.craft.make.length === 0) return 0;
  const plan = planCraft(s, c, rates, sec);
  for (const [id, d] of Object.entries(plan.delta)) {
    s.craft.stock[id] = Math.max(0, (s.craft.stock[id] ?? 0) + d);
  }
  return plan.cost;
}

/** 部品の強化を買えるか（解放済み・まだ持っていない・お金と部品が足りる）。 */
export function canBuyPartUpgrade(s: GameState, u: PartUpgradeDef): boolean {
  if (s.craft.upgrades.includes(u.id) || !isUnlocked(u.unlock, s) || s.money < u.cost) return false;
  return Object.entries(u.parts).every(([id, n]) => (s.craft.stock[id] ?? 0) >= n);
}

/** 部品の強化を買う（お金と部品を払う）。 */
export function buyPartUpgrade(s: GameState, c: Content, id: string): boolean {
  const u = byId(c.partUpgrades, id);
  if (!u || !canBuyPartUpgrade(s, u)) return false;
  s.money -= u.cost;
  for (const [part, n] of Object.entries(u.parts))
    s.craft.stock[part] = (s.craft.stock[part] ?? 0) - n;
  s.craft.upgrades.push(u.id);
  return true;
}

/** 移転：工房・部品・部品の強化は、お金で買ったものと同じく消える。 */
export function resetCraftForRelocation(s: GameState): void {
  s.craft = newCraft();
}
