import type { Content } from "../content";
import { checkAchievements } from "./achievements";
import { decayMood, runAutoFeeder, updateCatFind } from "./cat";
import { updateFever } from "./fever";
import { produce } from "./produce";
import { ratesFor } from "./rates";
import type { FeverViewHint, GameState, Rng } from "./types";
import { updateWorms } from "./worm";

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
  s.now += dtMs;
  s.stats.playMs += dtMs;
  s.stats.runPlayMs += dtMs;
  decayMood(s, c, dtMs);
  const fedPoints = runAutoFeeder(s, c);
  const rates = ratesFor(s, c);
  const made = produce(s, c, rates, dtMs);
  const catFind = updateCatFind(s, rates.moneyPerSec, rng);
  const fever = updateFever(s, c, rng, view);
  const worm = updateWorms(s, c, rng);
  const newAchievements = checkAchievements(s, c);
  const catPoints = fedPoints + made.catPoints;
  return { newLayers: made.newLayers, newAchievements, fever, catPoints, catFind, worm };
}
