// バランス確認用の「ふつうに遊ぶ人」の真似（テスト専用。ゲーム本体からは使わない）。
// 決まった手順で買い物・クリック・餌やりをし、放置は applyOffline でまとめて進める。
import { BALANCE } from "../content";
import type { Content, LayerDef, MachineDef } from "../content";
import {
  buyCatUpgrade,
  buyMachine,
  buyUpgrade,
  canPlace,
  machineCost,
  mergeMachines,
} from "./actions";
import { canFeed, feedCat } from "./cat";
import { advanceDepth, isUnlocked, unlockedLayers } from "./dig";
import { collectEffects, mult } from "./effects";
import {
  affectedBySettings,
  buySlot,
  layerSettingsOpen,
  MAX_SLOTS,
  MODULE_KINDS,
  mulsOf,
  NO_SETTING,
  setModule,
  setOverclock,
  settingOf,
  slotCost,
  withModule,
  type LayerMuls,
} from "./layer-settings";
import { applyOffline } from "./offline";
import { pendingBlueprints } from "./prestige";
import { computeRates, currentLayer, type Rates } from "./rates";
import { newGame } from "./state";
import { tierOf, tierOutput, tierPower, tierUnits, type MergeTier } from "./tier";
import { tick } from "./tick";
import type { GameState, LayerSetting } from "./types";

/** 遊んでいるあいだの1秒あたりのクリック数。 */
export const BOT_CPS = 5;
/** 使ったお金のうち、掘削（深さ）に回す割合の目安。 */
const DIG_SHARE = 0.3;
/** 買い物を考える間隔と、買える見込みの範囲（今のお金＋収入の何秒分まで）。 */
const BUY_EVERY_MS = 5_000;
const NEAR_SEC = 60;
const FAR_SEC = 600;
/** まとめたクリックに使うレートを取り直す間隔。 */
const CLICK_RATES_MS = 10_000;

type Gain = { prod: number; dig: number };
interface Option extends Gain {
  cost: number;
  /** 買う（変える）。お金を払わない変更（層の設定）は、変えたら true を返す。 */
  buy: (s: GameState) => boolean | void;
}

/** 評価の物差し：お金/秒（クリック込み）と、掘削量/秒（クリック込み）。 */
function value(s: GameState, c: Content): Gain {
  const r = computeRates(s, c);
  return { prod: r.moneyPerSec + r.clickMoney * BOT_CPS, dig: r.digPower + r.clickPower * BOT_CPS };
}

type Caps = { mine: number; transport: number; smelt: number };
interface LayerModel {
  def: LayerDef;
  plain: Caps;
  /** 電力を使う機械の分（電力の効率を掛ける前）。 */
  powered: Caps;
  /** 層の設定が効く、電動の機械の電力（設定の倍率を掛ける前）。 */
  use: number;
  /** 層の設定と、その倍率（設定を変えてみるときは差し替えて戻す）。 */
  set: Readonly<LayerSetting>;
  muls: LayerMuls;
}
/**
 * 買い物を考えるための、生産の小さな模型（computeRates と同じ式を、工程ごとの能力の合計だけで計算する）。
 * 機械を1台足したときの伸びを、全部を数え直さずに見積もるため。
 */
interface Model {
  layers: Map<string, LayerModel>;
  ship: number;
  gen: number;
  use: number;
  digPlain: number;
  digPowered: number;
  gm: number;
  /** 「種類\u0000置き場」ごとの台数分（値段の計算用。まとめても変わらない）。 */
  counts: Map<string, number>;
  /** 「種類\u0000置き場」ごとの、ティアごとの機械の数 [ティア1, 改良型, 上位型]（まとめる候補用）。 */
  tiers: Map<string, [number, number, number]>;
  unit: (d: MachineDef) => number;
  genUnit: (d: MachineDef) => number;
  puMult: number;
}

const countKey = (type: string, place: string) => `${type}\u0000${place}`;

function buildModel(s: GameState, c: Content): Model {
  const eff = collectEffects(s, c);
  const puMult = mult(eff, { kind: "powerUse" });
  const unitCache = new Map<string, number>();
  const unit = (d: MachineDef) => {
    let u = unitCache.get(d.id);
    if (u === undefined) {
      u =
        d.output *
        mult(eff, { kind: "machine", id: d.id }) *
        mult(eff, { kind: "stage", stage: d.stage });
      unitCache.set(d.id, u);
    }
    return u;
  };
  const genUnit = (d: MachineDef) => d.output * mult(eff, { kind: "machine", id: d.id });
  const m: Model = {
    layers: new Map(),
    ship: 0,
    gen: 0,
    use: 0,
    digPlain: 0,
    digPowered: 0,
    gm: mult(eff, { kind: "global" }),
    counts: new Map(),
    tiers: new Map(),
    unit,
    genUnit,
    puMult,
  };
  const open = layerSettingsOpen(s);
  for (const l of unlockedLayers(s, c)) {
    const set = open ? settingOf(s, l.id) : NO_SETTING;
    m.layers.set(l.id, {
      def: l,
      plain: { mine: 0, transport: 0, smelt: 0 },
      powered: { mine: 0, transport: 0, smelt: 0 },
      use: 0,
      set,
      muls: mulsOf(set),
    });
  }
  const defs = new Map(c.machines.map((d) => [d.id, d]));
  for (const inst of s.machines) {
    const d = defs.get(inst.type);
    if (!d) continue;
    const k = countKey(d.id, inst.layer);
    const tier = tierOf(inst);
    m.counts.set(k, (m.counts.get(k) ?? 0) + tierUnits(tier));
    let t = m.tiers.get(k);
    if (!t) m.tiers.set(k, (t = [0, 0, 0]));
    t[tier - 1]!++;
    addToModel(m, d, inst.layer, tierOutput(tier), tierPower(tier));
  }
  return m;
}

/**
 * 模型に機械を足す（負なら取り除く）。out は生産、pow は電力を、ティア1の何台分として足すか
 * （ふつうの機械 n 台なら両方 n。まとめた機械は生産が多く電力が少ない）。
 */
function addToModel(m: Model, d: MachineDef, place: string, out: number, pow = out): void {
  const n = out;
  if (d.stage === "power") m.gen += n * m.genUnit(d);
  const l = m.layers.get(place);
  // 層の設定が効く電動の機械の電力は層ごとに持つ（設定の倍率は modelValue で掛ける）
  if (l && affectedBySettings(d) && d.powerUse > 0) l.use += pow * d.powerUse * m.puMult;
  else m.use += pow * d.powerUse * m.puMult;
  const u = n * m.unit(d);
  if (d.stage === "dig") {
    if (d.powerUse > 0) m.digPowered += u;
    else m.digPlain += u;
  } else if (d.stage === "ship") {
    m.ship += u;
  } else if (d.stage === "mine" || d.stage === "transport" || d.stage === "smelt") {
    if (l) (d.powerUse > 0 ? l.powered : l.plain)[d.stage] += u;
  }
}

/** 模型の電力（層の設定の倍率込み）。 */
function totalUse(m: Model): number {
  let use = m.use;
  for (const l of m.layers.values()) use += l.use * l.muls.power;
  return use;
}

/** 模型のお金/秒と掘削量/秒（クリックを除く）。 */
function modelValue(m: Model): Gain {
  const use = totalUse(m);
  const e = use <= m.gen ? 1 : m.gen / use;
  let inflow = 0;
  let money = 0;
  for (const l of m.layers.values()) {
    const { out, plainOut, value } = l.muls;
    const cap = (st: keyof Caps) => plainOut * l.plain[st] + out * e * l.powered[st];
    const flow = Math.min(cap("mine"), cap("transport"));
    const ingot = Math.min(flow, cap("smelt"));
    inflow += flow;
    money += ((flow - ingot) * l.def.oreValue + ingot * l.def.ingotValue) * value;
  }
  const scale = inflow > m.ship ? (inflow > 0 ? m.ship / inflow : 0) : 1;
  return { prod: money * scale * m.gm, dig: (m.digPlain + e * m.digPowered) * m.gm };
}

function price(s: GameState, c: Content, m: Model, d: MachineDef, place: string): number {
  const costMul =
    d.placement === "layer" ? (c.layers.find((l) => l.id === place)?.costMul ?? 1) : 1;
  return machineCost(d, m.counts.get(countKey(d.id, place)) ?? 0, costMul);
}

type Item = [MachineDef, string];

/** 電力がいちばん安く手に入る発電機と、その置き場（homeLayer のある発電機はその層だけ）。 */
function bestGen(s: GameState, c: Content, m: Model): { item: Item; perPower: number } | null {
  let best: { item: Item; perPower: number } | null = null;
  for (const g of c.machines) {
    if (g.stage !== "power" || !isUnlocked(g.unlock, s)) continue;
    for (const l of m.layers.values()) {
      if (!canPlace(g, l.def.id)) continue;
      const per = price(s, c, m, g, l.def.id) / m.genUnit(g);
      if (!best || per < best.perPower) best = { item: [g, l.def.id], perPower: per };
    }
  }
  return best;
}

/** 層の設定の変更（模型で試し、本物では apply で変える）。cost は払うお金（枠を買うとき）。 */
interface SettingChange {
  layer: string;
  set: LayerSetting;
  cost: number;
  apply: (s: GameState) => boolean;
}

/**
 * 模型の上で items を置いてみる（change があれば、その層の設定も変えてみる）。電力が足りなくなるなら、
 * 足りるまで発電機も足す（その代金も含める）。模型は元に戻す。
 */
function trial(
  s: GameState,
  c: Content,
  m: Model,
  base: Gain,
  items: Item[],
  change?: SettingChange,
): Option {
  let cost = change?.cost ?? 0;
  const all: Item[] = [];
  const cl = change ? m.layers.get(change.layer) : undefined;
  const saved = cl ? { set: cl.set, muls: cl.muls } : undefined;
  if (cl && change) {
    cl.set = change.set;
    cl.muls = mulsOf(change.set);
  }
  const put = ([d, place]: Item) => {
    cost += price(s, c, m, d, place);
    const k = countKey(d.id, place);
    m.counts.set(k, (m.counts.get(k) ?? 0) + 1);
    addToModel(m, d, place, 1);
    all.push([d, place]);
  };
  items.forEach(put);
  for (let i = 0; i < 50 && totalUse(m) > m.gen; i++) {
    const g = bestGen(s, c, m);
    if (!g) break;
    put(g.item);
  }
  const v = modelValue(m);
  for (const [d, place] of all) {
    const k = countKey(d.id, place);
    m.counts.set(k, m.counts.get(k)! - 1);
    addToModel(m, d, place, -1);
  }
  if (cl && saved) {
    cl.set = saved.set;
    cl.muls = saved.muls;
  }
  return {
    cost,
    prod: v.prod - base.prod,
    dig: v.dig - base.dig,
    buy: (st) => {
      const changed = change ? change.apply(st) : false;
      for (const [d, place] of all) buyMachine(st, c, d.id, place);
      return changed;
    },
  };
}

/** 設定の変更で伸びるとみなす、いまの値に対する割合（計算の誤差で入れたり切ったりしないように）。 */
const SETTING_EPS = 1e-9;

/**
 * 層の設定の候補（オーバークロックの入り切り、枠ごとのモジュールのはめ替え、枠を買ってはめる）。
 * 合わせ方と同じく模型で見積もり、電力が足りなくなるなら発電機の代金も入れる。お金も掘削も減らさず、
 * どちらかが伸びるものだけを候補にする（入れたり切ったりを繰り返さないように）。
 */
function settingOptions(s: GameState, c: Content, m: Model, base: Gain): Option[] {
  if (!layerSettingsOpen(s)) return [];
  const out: Option[] = [];
  const consider = (change: SettingChange) => {
    const o = trial(s, c, m, base, [], change);
    const tolP = SETTING_EPS * Math.abs(base.prod);
    const tolD = SETTING_EPS * Math.abs(base.dig);
    if (o.prod < -tolP || o.dig < -tolD) return;
    if (o.prod > tolP || o.dig > tolD) out.push(o);
  };
  for (const l of m.layers.values()) {
    if (l.use <= 0 && l.plain.mine + l.plain.transport + l.plain.smelt <= 0) continue;
    const layer = l.def.id;
    const cur = l.set;
    consider({
      layer,
      set: { ...cur, modules: [...cur.modules], overclock: !cur.overclock },
      cost: 0,
      apply: (st) => setOverclock(st, c, layer, !cur.overclock),
    });
    for (let i = 0; i < cur.slots; i++) {
      for (const kind of [null, ...MODULE_KINDS]) {
        const next = withModule(cur, i, kind);
        if (!next) continue;
        consider({ layer, set: next, cost: 0, apply: (st) => setModule(st, c, layer, i, kind) });
      }
    }
    if (cur.slots < MAX_SLOTS) {
      const bought = { ...cur, modules: [...cur.modules], slots: cur.slots + 1 };
      for (const kind of MODULE_KINDS) {
        const next = withModule(bought, cur.slots, kind)!;
        consider({
          layer,
          set: next,
          cost: slotCost(c, layer, cur.slots),
          apply: (st) => buySlot(st, c, layer) && setModule(st, c, layer, cur.slots, kind),
        });
      }
    }
  }
  return out;
}

/**
 * 置き場 place の d を tier に1組まとめる候補（まとめられる組があるときだけ）。値段はその置き場の
 * 次の1台の値段の tierMergeCost 倍（mergeCost と同じ）。伸びは模型で見積もる（電力が減る分も入る）。
 */
function mergeTrial(
  s: GameState,
  c: Content,
  m: Model,
  base: Gain,
  d: MachineDef,
  place: string,
  tier: MergeTier,
): Option | null {
  const t = m.tiers.get(countKey(d.id, place));
  if (!t || t[tier - 2]! < BALANCE.tierSize) return null;
  const from = (tier - 1) as 1 | 2;
  const out = tierOutput(tier) - BALANCE.tierSize * tierOutput(from);
  const pow = tierPower(tier) - BALANCE.tierSize * tierPower(from);
  addToModel(m, d, place, out, pow);
  const v = modelValue(m);
  addToModel(m, d, place, -out, -pow);
  return {
    cost: BALANCE.tierMergeCost[tier] * price(s, c, m, d, place),
    prod: v.prod - base.prod,
    dig: v.dig - base.dig,
    buy: (st) => void mergeMachines(st, c, d.id, place, tier, 1),
  };
}

/** 置き場で、出力あたりの値段（電力の分の発電機代も足す）がいちばん安い機械（その置き場に置けるものだけ）。 */
function cheapestOf(
  s: GameState,
  c: Content,
  m: Model,
  defs: MachineDef[],
  place: string,
  perPower: number,
): MachineDef | undefined {
  let best: MachineDef | undefined;
  let bestR = Infinity;
  for (const d of defs) {
    if (!canPlace(d, place)) continue;
    const power = d.powerUse > 0 ? d.powerUse * perPower : 0;
    const r = (price(s, c, m, d, place) + power) / d.output;
    if (r < bestR) {
      bestR = r;
      best = d;
    }
  }
  return best;
}

/**
 * 買い物の候補：各層のライン（採掘・運搬・精錬のどれか1台、採掘と運搬の組、出荷も足した組）、
 * 出荷、発電、掘削機、アップグレード。機械は模型で、アップグレードは本物の計算で見積もる。
 */
function options(s: GameState, c: Content, upgradeGains: Map<string, Gain>): Option[] {
  const m = buildModel(s, c);
  const base = modelValue(m);
  const out: Option[] = [];
  const defs = c.machines.filter((d) => d.stage !== "cat" && isUnlocked(d.unlock, s));
  const byStage = (st: string) => defs.filter((d) => d.stage === st);
  const pp = bestGen(s, c, m)?.perPower ?? Infinity;
  const ship = cheapestOf(s, c, m, byStage("ship"), "surface", pp);
  const add = (items: Item[]) => out.push(trial(s, c, m, base, items));
  for (const l of m.layers.values()) {
    const id = l.def.id;
    const mine = cheapestOf(s, c, m, byStage("mine"), id, pp);
    const tr = cheapestOf(s, c, m, byStage("transport"), id, pp);
    const sm = cheapestOf(s, c, m, byStage("smelt"), id, pp);
    if (mine) add([[mine, id]]);
    if (tr) add([[tr, id]]);
    if (sm) add([[sm, id]]);
    if (mine && tr) {
      add([
        [mine, id],
        [tr, id],
      ]);
      if (ship) {
        add([
          [mine, id],
          [tr, id],
          [ship, "surface"],
        ]);
      }
    }
  }
  if (ship) add([[ship, "surface"]]);
  const gen = bestGen(s, c, m);
  if (gen && totalUse(m) > m.gen) add([gen.item]);
  for (const d of byStage("dig")) add([[d, "frontier"]]);
  // 機械のティア：同じ種類・同じ置き場に10台（改良型10台）あれば、まとめるのも候補にする
  for (const [k, t] of m.tiers) {
    if (t[0] < BALANCE.tierSize && t[1] < BALANCE.tierSize) continue;
    const [type, place] = k.split("\u0000") as [string, string];
    const d = c.machines.find((x) => x.id === type);
    if (!d || d.stage === "cat") continue;
    for (const tier of [2, 3] as const) {
      const o = mergeTrial(s, c, m, base, d, place, tier);
      if (o) out.push(o);
    }
  }
  // 層の設定（オーバークロック・モジュール）：模型で伸びるときだけ使う
  out.push(...settingOptions(s, c, m, base));
  let before: Gain | null = null;
  for (const u of c.upgrades) {
    if (s.upgrades.includes(u.id) || !isUnlocked(u.unlock, s)) continue;
    let g = upgradeGains.get(u.id);
    if (!g) {
      before ??= value(s, c);
      s.upgrades.push(u.id);
      const after = value(s, c);
      s.upgrades.pop();
      g = { prod: after.prod - before.prod, dig: after.dig - before.dig };
      upgradeGains.set(u.id, g);
    }
    out.push({ cost: u.cost, ...g, buy: (st) => void buyUpgrade(st, c, u.id) });
  }
  return out;
}

interface Spend {
  dig: number;
  prod: number;
  /** この値段まで貯まったら、また考える。 */
  waitFor: number;
  /** アップグレードの見積もりを最後に作り直してから買った回数。 */
  sinceUpgradeEval: number;
}

/**
 * 1回分の買い物。買えたら true。
 * 掘削に使ったお金が全体の DIG_SHARE 未満なら掘削を、そうでなければ生産を伸ばす。
 * 1分で届く範囲で費用あたりの伸びが最大のものを買い、無ければ10分で届く範囲の最良を目標に貯める。
 * その系統に伸びるものが何も無いときだけ、もう一方の系統を見る。
 */
function buyOne(
  s: GameState,
  c: Content,
  spend: Spend,
  income: number,
  upgradeGains: Map<string, Gain>,
): boolean {
  const near = s.money + income * NEAR_SEC;
  const far = s.money + income * FAR_SEC;
  const opts = options(s, c, upgradeGains);
  const pick = (key: keyof Gain, reach: number) => {
    let best: Option | null = null;
    for (const o of opts) {
      if (!(o[key] > 0) || o.cost > reach) continue;
      if (!best || o[key] / o.cost > best[key] / best.cost) best = o;
    }
    return best;
  };
  const digMode = spend.dig < DIG_SHARE * (spend.dig + spend.prod);
  const first = digMode ? "dig" : "prod";
  const other = digMode ? "prod" : "dig";
  let forDig = digMode;
  let best = pick(first, near) ?? pick(first, far);
  if (!best) {
    forDig = !digMode;
    best = pick(other, near) ?? pick(other, far);
  }
  if (!best || best.cost > s.money) {
    spend.waitFor = best ? best.cost : s.money + 1;
    return false;
  }
  const before = s.money;
  const ups = s.upgrades.length;
  const changed = best.buy(s) === true;
  const paid = before - s.money;
  if (!(paid > 0) && !changed) return false;
  if (forDig) spend.dig += Math.max(0, paid);
  else spend.prod += Math.max(0, paid);
  // アップグレードの見積もりは、何かを買ったら古くなる（機械が増えると倍率の効き目も増える。
  // 層の設定を変えても同じ）
  if (s.upgrades.length !== ups || changed || ++spend.sinceUpgradeEval >= 20) {
    upgradeGains.clear();
    spend.sinceUpgradeEval = 0;
  }
  return true;
}

export interface Mark {
  /** ゲーム内の経過時間（ms）。 */
  at: number;
  /** そのうち遊んでいた時間（ms）。 */
  active: number;
}
export interface BotRun {
  s: GameState;
  /** 層に着いた時刻。 */
  layerAt: Record<string, Mark>;
  /** 移転で設計図が1枚以上もらえるようになった時刻。 */
  blueprintAt: Mark | null;
  firstMachineAt: number;
}

/**
 * 遊ぶ（activeMs のあいだ、毎秒 BOT_CPS 回クリック・餌・買い物）→ 放置（offlineMs）を maxMs まで繰り返す。
 * clickUntilMs を過ぎたらクリックだけやめる。stopWhen が true を返したらそこで止める。
 */
export function runBot(
  c: Content,
  o: {
    activeMs: number;
    offlineMs: number;
    maxMs: number;
    stepMs?: number;
    clickUntilMs?: number;
    stopWhen?: (run: BotRun) => boolean;
  },
): BotRun {
  const step = o.stepMs ?? 1_000;
  const s = newGame(0);
  const run: BotRun = { s, layerAt: {}, blueprintAt: null, firstMachineAt: -1 };
  const spend: Spend = { dig: 0, prod: 0, waitFor: 0, sinceUpgradeEval: 0 };
  const upgradeGains = new Map<string, Gain>();
  const rng = () => 0.5;
  let active = 0;
  let clickAcc = 0;
  let clickRates: Rates | null = null;
  let clickRatesUntil = 0;
  let clickLayerEnd = 0;
  let nextBuy = 0;
  let lastRound = -Infinity;
  /** upgradeGains を作ったときの実績の数（子猫の強化の見積もりはミルクで変わる）。 */
  let gainsAch = s.achievements.length;
  const mark = () => {
    for (const l of unlockedLayers(s, c)) run.layerAt[l.id] ??= { at: s.now, active };
    if (!run.blueprintAt && pendingBlueprints(s) >= 1) run.blueprintAt = { at: s.now, active };
  };
  while (s.now < o.maxMs) {
    const end = s.now + o.activeMs;
    while (s.now < end) {
      if (active < (o.clickUntilMs ?? Infinity)) {
        clickAcc += (BOT_CPS * step) / 1000;
        const n = Math.floor(clickAcc);
        if (n > 0) {
          // n 回分のクリックをまとめて入れる（click() と同じ式。速さのため、レートは数秒ごとに取り直す）
          clickAcc -= n;
          if (!clickRates || s.now >= clickRatesUntil || s.depth >= clickLayerEnd) {
            clickRates = computeRates(s, c);
            clickRatesUntil = s.now + CLICK_RATES_MS;
            clickLayerEnd = currentLayer(s.depth, c).endDepth;
          }
          const r = clickRates;
          s.stats.clicks += n;
          s.money += r.clickMoney * n;
          s.earnedThisRun += r.clickMoney * n;
          s.earnedAllTime += r.clickMoney * n;
          advanceDepth(s, c, r.clickPower * n);
        }
      }
      if (canFeed(s)) feedCat(s, c);
      if (s.now >= nextBuy && (s.money >= spend.waitFor || s.now - lastRound >= 60_000)) {
        nextBuy = s.now + BUY_EVERY_MS;
        lastRound = s.now;
        // 実績が増えると子猫の強化（ミルクに比例）の見積もりが古くなる
        if (s.achievements.length !== gainsAch) {
          upgradeGains.clear();
          spend.sinceUpgradeEval = 0;
          gainsAch = s.achievements.length;
        }
        const income = computeRates(s, c).moneyPerSec;
        for (let i = 0; i < 200 && buyOne(s, c, spend, income, upgradeGains); i++) {
          if (run.firstMachineAt < 0 && s.machines.length > 0) run.firstMachineAt = s.now;
        }
        for (const u of c.catUpgrades) buyCatUpgrade(s, c, u.id);
      }
      tick(s, c, step, rng);
      active += step;
      mark();
      if (o.stopWhen?.(run)) return run;
    }
    if (o.offlineMs > 0) {
      applyOffline(s, c, o.offlineMs);
      mark();
      if (o.stopWhen?.(run)) return run;
    }
  }
  return run;
}
