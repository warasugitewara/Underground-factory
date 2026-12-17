import { BALANCE } from "../content/balance";
import type { Stage } from "../content/types";
import { SPECIAL_STAGES } from "../core/combo";
import { guideFromSave } from "../core/guide";
import { MAX_SLOTS, MODULE_KINDS } from "../core/layer-settings";
import { tierOf } from "../core/tier";
import {
  BALANCE_REV,
  SAVE_VERSION,
  type ActiveSpecial,
  type GameState,
  type LayerSetting,
  type ModuleKind,
} from "../core/types";
import { cityFromSave } from "./city";
import { houseFromSave } from "./house";
import { packMachines, unpackMachines } from "./compact";
import { craftFromSave, seasonsFromSave, wormsFromSave } from "./extras";
import { migrate } from "./migrations";

/**
 * 封筒の版（v）とセーブの形：
 * - 1：ふつうの形（data は GameState の JSON。machines は1台ずつ）。いまも既定はこれを書く。
 * - 2：版1と同じ形（cat.nextFindAt 入り）。公開しなかった c529c80..6564c25 が短いあいだだけ書いた。版1として読む。
 * - 3：短い形（COMPACT_VERSION）。data の machines の代わりに machineGroups（compact.ts）。
 *   まとめられない一覧（id の順でない）なら machines のまま書くこともある。
 * 版2と短い形を同じ版にしなかったのは、版2を「版1と同じ形」として読む古いページ（42d266d まで）や
 * 公開しなかった版が、短い形を読めない形として扱って新しいゲームを始めないように：版3なら、
 * 新しい版を守る仕組み（isNewerVersion）のあるページは書かずに再読み込みをお願いする。
 * - 4：短い形で、まとめた機械（改良型・上位型）がある（TIERED_COMPACT_VERSION。Ruling AP）。形は版3と同じで、
 *   ティアのある行（compact.ts）を含みうる。ティアを知らない版3のページはその行を「形がおかしい」として
 *   新しいゲームを始めてしまうので、版を分けて、新しい版を守る仕組みのあるページには「新しすぎる」と
 *   分かるようにした。まとめた機械の無い短い形は版3のまま。ふつうの形（版1）は tier 欄をそのまま持つ
 *   （古いページも機械をそのまま通す）。
 */
export const COMPACT_VERSION = 3;
/** 短い形で、まとめた機械があるときの版（Ruling AP）。 */
export const TIERED_COMPACT_VERSION = 4;
/** 読める版の上限。 */
export const NEWEST_READABLE_VERSION = TIERED_COMPACT_VERSION;
/**
 * 短い形（版3・4）で書くか。この版では書かない（読めるだけ）：新しい版を守る仕組みの入ったページが
 * しばらく公開されてから切り替える。
 */
export const WRITE_COMPACT = false;

export interface Envelope {
  app: "underground-factory";
  v: number;
  savedAt: number;
  sum: string;
  data: string;
  /** 書いたタブの識別子（無い古いセーブも読める。古いページは無視する）。 */
  tab?: string;
}

/** FNV-1a 32bit（UTF-16 コードユニット単位）を16進8桁で返す。 */
export function checksum(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * セーブの文字列を作る。tab は書いたタブ（別のタブとの書き合いを見分けるため）。
 * compact（既定は WRITE_COMPACT）なら短い形で書く（まとめた機械が無ければ版3、あれば版4：Ruling AP）。
 */
export function encode(
  s: GameState,
  savedAt: number,
  tab?: string,
  opts: { compact?: boolean } = {},
): string {
  const compact = opts.compact ?? WRITE_COMPACT;
  let data: string;
  if (compact) {
    const groups = packMachines(s.machines);
    const { machines: _, ...rest } = s;
    data = JSON.stringify(groups ? { ...rest, machineGroups: groups } : s);
  } else data = JSON.stringify(s);
  const env: Envelope = {
    app: "underground-factory",
    v: compact
      ? s.machines.some((m) => tierOf(m) > 1)
        ? TIERED_COMPACT_VERSION
        : COMPACT_VERSION
      : SAVE_VERSION,
    savedAt,
    sum: checksum(data),
    data,
  };
  if (tab !== undefined) env.tab = tab;
  return JSON.stringify(env);
}

export type DecodeResult =
  | {
      ok: true;
      state: GameState;
      /** セーブした時刻（封筒の savedAt）。 */
      savedAt: number;
      /** 書いたタブ（古いセーブや書き出しでは null）。 */
      tab: string | null;
    }
  | { ok: false; reason: "parse" | "app" | "checksum" | "version" | "shape" };

const fail = (reason: "parse" | "app" | "checksum" | "version" | "shape"): DecodeResult => ({
  ok: false,
  reason,
});

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isIdx = (x: unknown): x is number => isNum(x) && Number.isInteger(x) && x >= 0;
const isStr = (x: unknown): x is string => typeof x === "string";
const strArr = (x: unknown): boolean => Array.isArray(x) && x.every(isStr);
const NUMS = [
  "version",
  "now",
  "savedAt",
  "money",
  "earnedThisRun",
  "earnedAllTime",
  "depth",
  "oreMinedAllTime",
  "nextMachineId",
  "balanceRev",
] as const;
const FEVER_KINDS = ["frenzy", "drillRush", "lucky"];
/** 最初の版からある記録（無い・数でなければセーブごと読まない）。 */
const OLD_STATS = ["clicks", "relocations", "feversClaimed", "playMs"] as const;
/**
 * あとで足した記録（Ruling BC：放置の記録と、この移転の時間）。無い（古いセーブ）・数でない・負なら 0
 * （セーブごとは捨てない）。古いページは記録を hasNums で OLD_STATS だけ見るので、欄が増えても読める。
 * 開いたままの古いページで遊んだぶんは playMs だけ増え、これらは増えない（古いページは知らない欄）。
 * そのぶん「この移転の時間」や放置の記録が少なめに出るだけで、セーブは消えない。古いページは
 * 直せないので、そのままにする（2026-12-17 確認）。
 */
const NEW_STATS = ["awayMs", "awayLongestMs", "awayEarned", "runPlayMs", "runAwayMs"] as const;

/** 工程スペシャルの一覧：無い（古いセーブ）なら []、形のおかしいものは捨てる（セーブごとは捨てない）。 */
function specialsFromSave(x: unknown): ActiveSpecial[] {
  if (!Array.isArray(x)) return [];
  const out: ActiveSpecial[] = [];
  for (const sp of x) {
    if (
      isObj(sp) &&
      isStr(sp.stage) &&
      (SPECIAL_STAGES as readonly string[]).includes(sp.stage) &&
      isNum(sp.mul) &&
      sp.mul > 0 &&
      isNum(sp.endsAt)
    )
      out.push({ stage: sp.stage as Stage, mul: sp.mul, endsAt: sp.endsAt });
  }
  return out;
}

/**
 * 層の設定（あとで足した欄）：無い・形がおかしいなら {}。層ごとに見て、形のおかしい層は捨て、
 * おかしい値は直す（セーブごとは捨てない）：オーバークロックは true のときだけ入、枠の数は 0..2 の整数
 * （でなければ 0）、モジュールは知っている種類だけを枠の数まで。
 */
export function layerSettingsFromSave(x: unknown): Record<string, LayerSetting> {
  const out: Record<string, LayerSetting> = {};
  if (!isObj(x)) return out;
  for (const [layer, v] of Object.entries(x)) {
    // "__proto__" は普通のオブジェクトのキーにすると欄ではなく元の型を変えてしまうので読まない
    if (layer === "__proto__" || !isObj(v)) continue;
    const slots =
      isNum(v.slots) && Number.isInteger(v.slots) && v.slots >= 0 && v.slots <= MAX_SLOTS
        ? v.slots
        : 0;
    const modules = (Array.isArray(v.modules) ? v.modules : [])
      .filter((k): k is ModuleKind => (MODULE_KINDS as readonly unknown[]).includes(k))
      .slice(0, slots);
    out[layer] = { overclock: v.overclock === true, slots, modules };
  }
  return out;
}

/** 機械の tier 欄があって、2・3 のどちらでもない。 */
const badTier = (m: unknown): boolean => isObj(m) && "tier" in m && m.tier !== 2 && m.tier !== 3;

const isGuide = (g: unknown): boolean =>
  isObj(g) && isStr(g.step) && typeof g.hidden === "boolean" && isNum(g.closeAt);

function hasNums(o: Obj, keys: readonly string[]): boolean {
  return keys.every((k) => isNum(o[k]));
}

/**
 * 最初の版のあとで足した欄を、無ければ既定値で埋める（古いセーブも、壊れた値も、捨てずに読む）。
 * 形がおかしいものは触らず、isGameState に任せる。
 */
function withDefaults(raw: unknown, fromVersion: number): unknown {
  if (!isObj(raw)) return raw;
  const out: Obj = { ...raw, version: SAVE_VERSION };
  // バランスの印：無ければ調整より前のセーブ（0）。版2を書いたのは調整後の版だけ
  if (!isNum(raw.balanceRev)) out.balanceRev = fromVersion >= 2 ? BALANCE_REV : 0;
  if (isObj(raw.cat) && isNum(raw.now) && !isNum(raw.cat.nextFindAt)) {
    out.cat = { ...raw.cat, nextFindAt: raw.now + BALANCE.catFindIntervalMs[0] };
  }
  // はじめての案内：無い（古いセーブ）・壊れていれば最初から、公開前の添字は段の id へ。済んだ段は
  // 読み込んだあとに黙って済む
  out.guide = guideFromSave(raw.guide);
  // 工程スペシャル（あとで足した欄）：無ければ []、壊れたものだけ捨てる
  if (isObj(raw.fever))
    out.fever = { ...raw.fever, specials: specialsFromSave(raw.fever.specials) };
  // 層の設定（あとで足した欄）：無ければ {}、壊れた層だけ捨てる・直す
  out.layerSettings = layerSettingsFromSave(raw.layerSettings);
  // 放置の記録とこの移転の時間（あとで足した欄・Ruling BC）：無い・壊れていれば 0
  if (isObj(raw.stats)) {
    const stats: Obj = { ...raw.stats };
    for (const k of NEW_STATS) {
      const v = stats[k];
      if (!(isNum(v) && v >= 0)) stats[k] = 0;
    }
    out.stats = stats;
  }
  // 地底のワーム・季節の鉱石・部品と自動クラフト（あとで足した欄、extras.ts）：無ければ既定値、壊れた値は直す
  if (isNum(raw.now)) out.worms = wormsFromSave(raw.worms, raw.now);
  out.seasons = seasonsFromSave(raw.seasons);
  out.craft = craftFromSave(raw.craft);
  // 工場都市（あとで足した欄・Ruling AW）：無ければまだ何も建てていない、壊れた値は直す
  out.city = cityFromSave(raw.city);
  // 家の中（あとで足した欄）：無ければ家具なし・茶トラ、壊れた値は直す
  out.house = houseFromSave(raw.house);
  // 機械のティア（あとで足した欄）：無ければふつうの機械、おかしい値はふつうの機械にする（捨てない）
  if (Array.isArray(raw.machines) && raw.machines.some(badTier)) {
    out.machines = raw.machines.map((m: unknown) => {
      if (!badTier(m)) return m;
      const { tier: _, ...rest } = m as Obj;
      return rest;
    });
  }
  return out;
}

/** 必須キーと型を検証する。成功すれば GameState として安全に扱える。 */
function isGameState(x: unknown): x is GameState {
  if (!isObj(x)) return false;
  if (!hasNums(x, NUMS)) return false;
  if (!Array.isArray(x.machines)) return false;
  for (const m of x.machines) {
    if (!isObj(m) || !isIdx(m.id) || !isStr(m.type) || !isStr(m.layer) || !isIdx(m.slot))
      return false;
  }
  if (!strArr(x.upgrades) || !strArr(x.achievements)) return false;
  if (!isObj(x.machineLevels) || !Object.values(x.machineLevels).every(isNum)) return false;
  const cat = x.cat;
  if (
    !isObj(cat) ||
    !hasNums(cat, ["mood", "points", "pointProgress", "lastFedAt", "nextFindAt"]) ||
    !strArr(cat.upgrades)
  )
    return false;
  const bp = x.blueprints;
  if (!isObj(bp) || !hasNums(bp, ["total", "unspent"]) || !strArr(bp.upgrades)) return false;
  const fv = x.fever;
  if (!isObj(fv) || !isNum(fv.nextSpawnAt) || !Array.isArray(fv.active)) return false;
  if (fv.spot !== null) {
    const sp = fv.spot;
    if (!isObj(sp) || !isStr(sp.layer) || !hasNums(sp, ["u", "v", "expiresAt"])) return false;
  }
  for (const a of fv.active) {
    if (!isObj(a) || !isStr(a.kind) || !FEVER_KINDS.includes(a.kind) || !isNum(a.endsAt))
      return false;
  }
  if (!Array.isArray(fv.specials)) return false;
  const st = x.stats;
  if (!isObj(st) || !hasNums(st, OLD_STATS) || !hasNums(st, NEW_STATS)) return false;
  if (!isGuide(x.guide)) return false;
  if (!isObj(x.layerSettings)) return false;
  if (!isObj(x.worms) || !Array.isArray(x.worms.list)) return false;
  if (!isObj(x.seasons) || !strArr(x.seasons.found)) return false;
  if (!isObj(x.craft) || !isObj(x.craft.stock)) return false;
  if (!isObj(x.city) || !isNum(x.city.built) || !isNum(x.city.poured)) return false;
  if (!isObj(x.house) || !strArr(x.house.owned) || !strArr(x.house.placed)) return false;
  return true;
}

/**
 * このゲームのセーブで、版がこのページの読める版より新しいか（新しい版のページが書いたもの）。
 * そうなら読めなくても壊れてはいないので、このページは何も書かずに再読み込みをお願いする。
 */
export function isNewerVersion(text: string | null): boolean {
  const v = envelopeVersion(text);
  return v !== null && Number.isInteger(v) && v > NEWEST_READABLE_VERSION;
}

/**
 * encode が書く封筒の頭（{"app":"underground-factory","v":N,…）。data より前にあるので、
 * 大きなセーブでも全体を JSON.parse せずに版が分かる。
 */
const ENVELOPE_HEAD = /^\{"app":"underground-factory","v":(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)[,}]/;

/** このゲームの封筒の版 v（数でなければ・このゲームの封筒でなければ null）。 */
function envelopeVersion(text: string | null): number | null {
  if (text === null) return null;
  const head = ENVELOPE_HEAD.exec(text.slice(0, 64));
  if (head) return Number(head[1]);
  // 欄の順が違う封筒（手で直したファイルなど）は、全体を読んで同じ決まりで見る
  try {
    const env: unknown = JSON.parse(text);
    if (!isObj(env) || env.app !== "underground-factory" || !isNum(env.v)) return null;
    return env.v;
  } catch {
    return null;
  }
}

export function decode(text: string): DecodeResult {
  let env: unknown;
  try {
    env = JSON.parse(text);
  } catch {
    return fail("parse");
  }
  if (!isObj(env)) return fail("parse");
  if (env.app !== "underground-factory") return fail("app");
  if (!isNum(env.v) || !Number.isInteger(env.v) || env.v < 1) return fail("version");
  if (env.v > NEWEST_READABLE_VERSION) return fail("version");
  if (!isStr(env.data) || !isStr(env.sum)) return fail("parse");
  if (!isNum(env.savedAt)) return fail("parse");
  if (checksum(env.data) !== env.sum) return fail("checksum");
  let raw: unknown;
  try {
    raw = JSON.parse(env.data);
  } catch {
    return fail("parse");
  }
  // 短い形（版3・4）：機械のまとめを展開する。版1・2の封筒では展開しない（その形には無いもの）
  if (env.v >= COMPACT_VERSION && isObj(raw) && raw.machineGroups !== undefined) {
    if (raw.machines !== undefined) return fail("shape");
    const machines = unpackMachines(raw.machineGroups);
    if (!machines) return fail("shape");
    const { machineGroups: _, ...rest } = raw;
    raw = { ...rest, machines };
  }
  let migrated: unknown;
  try {
    migrated = withDefaults(migrate(raw, Math.min(env.v, SAVE_VERSION), SAVE_VERSION), env.v);
  } catch {
    return fail("shape");
  }
  if (!isGameState(migrated)) return fail("shape");
  return {
    ok: true,
    state: migrated,
    savedAt: env.savedAt as number,
    tab: isStr(env.tab) ? env.tab : null,
  };
}
