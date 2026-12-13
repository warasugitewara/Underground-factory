import type { Content } from "../content";
import { checkAchievements } from "./achievements";
import { accrueCatPoints, decayMood, runAutoFeeder, updateCatFind } from "./cat";
import { runCraft } from "./craft";
import { advanceDepth } from "./dig";
import { updateFever } from "./fever";
import { ratesFor } from "./rates";
import type { FeverViewHint, GameState, Rng } from "./types";
import { feedWorms, updateWorms } from "./worm";

export interface TickEvents {
  newLayers: string[];
  newAchievements: string[];
  fever: "spawned" | "expired" | null;
  /** 増えた猫ポイント（自動給餌機の餌と、時間で貯まる分）。 */
  catPoints: number;
  /** 猫が見つけてきたお金（無ければ 0）。 */
  catFind: number;
  /** 地底のワームが新しく出た。 */
  worm: boolean;
}

export function tick(
  s: GameState,
  c: Content,
  dtMs: number,
  rng: Rng,
  view?: () => FeverViewHint | null,
): TickEvents {
  if (!(dtMs > 0) || !Number.isFinite(dtMs)) {
    return {
      newLayers: [],
      newAchievements: [],
      fever: null,
      catPoints: 0,
      catFind: 0,
      worm: false,
    };
  }
  const dt = dtMs / 1000;
  s.now += dtMs;
  s.stats.playMs += dtMs;
  s.stats.runPlayMs += dtMs;
  decayMood(s, c, dtMs);
  let catPoints = runAutoFeeder(s, c);
  const rates = ratesFor(s, c);
  let gain = rates.moneyPerSec * dt;
  // 部品の自動クラフト（I6）：部品に回した延べ棒は売らない
  gain -= runCraft(s, c, rates, dt);
  // 地底のワーム（C6）：収入の一部を吸ってお腹にためる（倒すと返る）
  gain -= feedWorms(s, gain);
  s.money += gain;
  s.earnedThisRun += gain;
  s.earnedAllTime += gain;
  // 鉱石流量 = 各層の smelt 通過後の ore + ingot（lines[].ore/ingot）の合計
  let flow = 0;
  for (const l of rates.lines) flow += l.ore + l.ingot;
  s.oreMinedAllTime += flow * dt;
  const newLayers = advanceDepth(s, c, rates.digPower * dt);
  catPoints += accrueCatPoints(s, c, dtMs);
  const catFind = updateCatFind(s, rates.moneyPerSec, rng);
  const fever = updateFever(s, c, rng, view);
  const worm = updateWorms(s, c, rng);
  const newAchievements = checkAchievements(s, c);
  return { newLayers, newAchievements, fever, catPoints, catFind, worm };
}
