// eb07498（工程スペシャルの直前の版）の src/save/serialize.ts の形の検証 isGameState をそのまま写したもの。
// その版のページが、新しいセーブ（fever.specials 入り）を読めるかを確かめるテスト専用。手を入れないこと。
// 写したのは isGameState とその下請けだけ（封筒・チェックサムは v1-decoder.ts と同じなので省いた）。
import type { GameState } from "../../core/types";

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

const isGuide = (g: unknown): boolean =>
  isObj(g) && isStr(g.step) && typeof g.hidden === "boolean" && isNum(g.closeAt);

function hasNums(o: Obj, keys: readonly string[]): boolean {
  return keys.every((k) => isNum(o[k]));
}

/** 必須キーと型を検証する。成功すれば GameState として安全に扱える。 */
export function isGameState(x: unknown): x is GameState {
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
  if (!isGuide(x.guide)) return false;
  return true;
}
