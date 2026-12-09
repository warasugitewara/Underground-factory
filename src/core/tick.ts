import type { Content } from "../content";
import { checkAchievements } from "./achievements";
import { accrueCatPoints, decayMood, runAutoFeeder } from "./cat";
import { advanceDepth } from "./dig";
import { updateFever } from "./fever";
import { computeRates } from "./rates";
import type { GameState, Rng } from "./types";

export interface TickEvents {
  newLayers: string[];
  newAchievements: string[];
  fever: "spawned" | "expired" | null;
  catPoints: number;
}

export function tick(s: GameState, c: Content, dtMs: number, rng: Rng): TickEvents {
  if (!(dtMs > 0) || !Number.isFinite(dtMs)) {
    return { newLayers: [], newAchievements: [], fever: null, catPoints: 0 };
  }
  const dt = dtMs / 1000;
  s.now += dtMs;
  s.stats.playMs += dtMs;
  decayMood(s, c, dtMs);
  runAutoFeeder(s, c);
  const rates = computeRates(s, c);
  const gain = rates.moneyPerSec * dt;
  s.money += gain;
  s.earnedThisRun += gain;
  s.earnedAllTime += gain;
  // 鉱石流量 = 各層の smelt 通過後の ore + ingot（lines[].ore/ingot）の合計
  let flow = 0;
  for (const l of rates.lines) flow += l.ore + l.ingot;
  s.oreMinedAllTime += flow * dt;
  const newLayers = advanceDepth(s, c, rates.digMetersPerSec * dt);
  const catPoints = accrueCatPoints(s, c, dtMs);
  const fever = updateFever(s, c, rng);
  const newAchievements = checkAchievements(s, c);
  return { newLayers, newAchievements, fever, catPoints };
}
