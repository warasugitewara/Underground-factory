// 工場がしばらくのあいだに作り出したものを状態に足す。遊んでいるあいだ（core/tick）と留守の反映
// （core/offline）が同じこれを使うので、同じレートで同じ時間を過ごせば、どちらでも同じだけ増える。
import type { Content } from "../content";
import { accrueCatPoints } from "./cat";
import { runCraft } from "./craft";
import { advanceDepth } from "./dig";
import { shippedPerSec, type Rates } from "./rates";
import type { GameState } from "./types";
import { feedWorms } from "./worm";

/** 増えたもの（お金は、部品に回した分とワームが吸った分を引いたあと）。 */
export interface Produced {
  money: number;
  newLayers: string[];
  catPoints: number;
}

/**
 * レート rates のまま ms ミリ秒ぶん動かす：お金と稼いだ額・掘った鉱石・部品・ワームのお腹・深さ・猫ポイント。
 * 時計・猫の機嫌・フィーバー・ワームの出現・実績は、遊んでいるときと留守とで扱いが違うので呼び出し側で進める。
 */
export function produce(s: GameState, c: Content, rates: Rates, ms: number): Produced {
  const sec = ms / 1000;
  let money = rates.moneyPerSec * sec;
  // 部品の自動クラフト（I6）：部品に回した延べ棒は売らない
  money -= runCraft(s, c, rates, sec);
  // 地底のワーム（C6）：収入の一部を吸ってお腹にためる（倒すと返る）
  money -= feedWorms(s, money);
  s.money += money;
  s.earnedThisRun += money;
  s.earnedAllTime += money;
  s.oreMinedAllTime += shippedPerSec(rates) * sec;
  const newLayers = advanceDepth(s, c, rates.digPower * sec);
  const catPoints = accrueCatPoints(s, c, ms);
  return { money, newLayers, catPoints };
}
