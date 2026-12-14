// 41f13d2（feat/v1。2026-12-13 に gh-pages 79ab7bd として公開中の版）の src/save/city.ts をそのまま写したもの。
// その版のページが、この版の書いたセーブ（家の中の欄 house つき）をどう読むかを確かめるテスト専用（save/house.test.ts）。
// 手を入れないこと。変えたのは import の道のりだけ（__fixtures__ に置いたため）。
// 工場都市（Ruling AW）のセーブの欄。無ければ（古いセーブ）まだ何も建てていない。壊れた値は直す（セーブごとは捨てない）。
// 版は上げない（Ruling AW のセーブの決め事：案 a）：これまで公開したどのページも、知らない欄を
// 読み込み（{ ...raw }）でも移転（決まった欄だけ差し替える）でも書き込み（JSON.stringify(state)）でも
// そのまま持ち運ぶので、古いページで遊んだり移転したりしても都市の進みは消えない（save/city.test.ts）。
import { city as CITY } from "../../content/city";
import { newCity } from "../../core/state";
import type { CityState } from "../../core/types";

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const ms = (x: unknown): number | null => (isNum(x) && x >= 0 ? x : null);

/**
 * 完成した段階は 0..段階の数の整数（小数は切り捨て）。注ぎ込んだお金は 0 以上で、いまの段階の値段まで
 * （全部建てていれば 0）。記録は 0 以上の数か null。いちばん短い記録が無くて、はじめての記録があればそれ。
 */
export function cityFromSave(x: unknown, stages: readonly { cost: number }[] = CITY): CityState {
  const out = newCity();
  if (!isObj(x)) return out;
  out.built = isNum(x.built) ? Math.min(stages.length, Math.max(0, Math.floor(x.built))) : 0;
  const cost = stages[out.built]?.cost ?? 0;
  out.poured = isNum(x.poured) && x.poured > 0 ? Math.min(x.poured, cost) : 0;
  out.clearedAtPlayMs = ms(x.clearedAtPlayMs);
  const best = ms(x.bestClearMs);
  out.bestClearMs =
    best !== null && out.clearedAtPlayMs !== null
      ? Math.min(best, out.clearedAtPlayMs)
      : (best ?? out.clearedAtPlayMs);
  return out;
}
