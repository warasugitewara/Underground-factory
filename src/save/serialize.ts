import { SAVE_VERSION, type GameState } from "../core/types";
import { migrate } from "./migrations";

export interface Envelope {
  app: "underground-factory";
  v: number;
  savedAt: number;
  sum: string;
  data: string;
  /** 書いたタブの識別子（版2から。無い古いセーブも読める）。 */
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

/** セーブの文字列を作る。tab は書いたタブ（別のタブとの書き合いを見分けるため）。 */
export function encode(s: GameState, savedAt: number, tab?: string): string {
  const data = JSON.stringify(s);
  const env: Envelope = {
    app: "underground-factory",
    v: SAVE_VERSION,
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
] as const;
const FEVER_KINDS = ["frenzy", "drillRush", "lucky"];

function hasNums(o: Obj, keys: readonly string[]): boolean {
  return keys.every((k) => isNum(o[k]));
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
  const st = x.stats;
  if (!isObj(st) || !hasNums(st, ["clicks", "relocations", "feversClaimed", "playMs"]))
    return false;
  return true;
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
  if (env.v > SAVE_VERSION) return fail("version");
  if (!isStr(env.data) || !isStr(env.sum)) return fail("parse");
  if (!isNum(env.savedAt)) return fail("parse");
  if (checksum(env.data) !== env.sum) return fail("checksum");
  let raw: unknown;
  try {
    raw = JSON.parse(env.data);
  } catch {
    return fail("parse");
  }
  let migrated: unknown;
  try {
    migrated = migrate(raw, env.v, SAVE_VERSION);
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
