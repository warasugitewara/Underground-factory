import type { Content } from "../content";
import type { GameState } from "./types";

export function checkAchievements(s: GameState, c: Content): string[] {
  const added: string[] = [];
  for (const a of c.achievements) {
    if (s.achievements.includes(a.id)) continue;
    if (a.check(s, c)) {
      s.achievements.push(a.id);
      added.push(a.id);
    }
  }
  return added;
}
