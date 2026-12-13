// 58040e8（ほかのセッションのブランチ claude/project-thread-ha5m30、2834c56 として公開した版）の src/save/extras.ts をそのまま写したもの。
// その版のページが、この版の書いたセーブ（放置の記録の欄つき）をどう読むかを確かめるテスト専用（cross-58040e8.test.ts）。
// 手を入れないこと。変えたのは import の道のりだけ（__fixtures__ に置いたため。serialize・extras・compact はその版の写し）。
// あとで足した3つの仕組み（地底のワーム C6・季節の鉱石 C13・部品と自動クラフト I6）のセーブの欄。
// どれも無ければ（古いセーブ）既定値、壊れた値は直すか捨てる（セーブごとは捨てない）。
// 版は上げない：古いページはこの欄を知らないまま読み、書くときに落とす（そのページでは使えないので困らない）。
import { BALANCE } from "../../content/balance";
import { newCraft, newWorms } from "../../core/state";
import type { CraftState, SeasonState, Worm, WormState } from "../../core/types";

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isCount = (x: unknown): x is number => isNum(x) && Number.isInteger(x) && x >= 0;
const isStr = (x: unknown): x is string => typeof x === "string";
/** 文字列だけを、重ねずに。 */
const strList = (x: unknown): string[] => (Array.isArray(x) ? [...new Set(x.filter(isStr))] : []);
/** 0..1 に収める（数でなければ d）。 */
const unit = (x: unknown, d: number): number => (isNum(x) ? Math.min(1, Math.max(0, x)) : d);

function wormFromSave(x: unknown, now: number): Worm | null {
  if (!isObj(x) || !isCount(x.id) || !isStr(x.layer)) return null;
  return {
    id: x.id,
    layer: x.layer,
    u: unit(x.u, 0.5),
    v: unit(x.v, 0.5),
    eaten: isNum(x.eaten) && x.eaten > 0 ? x.eaten : 0,
    // 付いた時刻が先のこと（壊れた値）なら、いま付いたことにする
    since: isNum(x.since) && x.since <= now ? x.since : now,
    golden: x.golden === true,
  };
}

/** 地底のワーム：無ければ巣穴なし。数は最大まで、id は重ねず、次の id はいちばん大きい id より後に。 */
export function wormsFromSave(x: unknown, now: number): WormState {
  const out = newWorms(now);
  if (!isObj(x)) return out;
  out.nest = x.nest === true;
  out.calling = out.nest && x.calling === true;
  out.nextSpawnAt = isNum(x.nextSpawnAt) ? x.nextSpawnAt : now;
  out.popped = isCount(x.popped) ? x.popped : 0;
  out.goldenPopped = isCount(x.goldenPopped) ? Math.min(x.goldenPopped, out.popped) : 0;
  const seen = new Set<number>();
  for (const raw of Array.isArray(x.list) ? x.list : []) {
    const w = wormFromSave(raw, now);
    if (!w || seen.has(w.id) || out.list.length >= BALANCE.worm.max) continue;
    seen.add(w.id);
    out.list.push(w);
  }
  const top = Math.max(0, ...seen);
  out.nextId = isCount(x.nextId) && x.nextId > top ? x.nextId : top + 1;
  return out;
}

/** 季節の鉱石：無ければ何も見つけていない。進みは 0 以上の整数。 */
export function seasonsFromSave(x: unknown): SeasonState {
  if (!isObj(x)) return { found: [], progress: 0 };
  return { found: strList(x.found), progress: isCount(x.progress) ? x.progress : 0 };
}

/** 工房と部品：無ければ工房なし。レベルは 0..最大の整数、部品の数は 0 以上の数だけ残す。 */
export function craftFromSave(x: unknown): CraftState {
  const out = newCraft();
  if (!isObj(x)) return out;
  out.level = isCount(x.level) ? Math.min(x.level, BALANCE.craft.maxLevel) : 0;
  out.make = strList(x.make);
  out.upgrades = strList(x.upgrades);
  if (isObj(x.stock)) {
    for (const [id, n] of Object.entries(x.stock)) {
      // "__proto__" は普通のオブジェクトのキーにすると欄ではなく元の型を変えてしまうので読まない
      if (id === "__proto__" || !isNum(n) || n <= 0) continue;
      out.stock[id] = n;
    }
  }
  return out;
}
