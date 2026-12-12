import type { Content, LayerDef, Unlock } from "../content";
import { countOf } from "./machine-index";
import { currentLayer } from "./rates";
import type { GameState } from "./types";

/** 掘削力（量）を、層ごとの hardness で割りながら深さに反映する。新たに越えた層 id を返す。 */
export function advanceDepth(s: GameState, c: Content, digPower: number): string[] {
  const crossed: string[] = [];
  if (!Number.isFinite(digPower) || digPower <= 0) return crossed;
  let power = digPower;
  for (let guard = 0; power > 0 && guard < 1000; guard++) {
    const layer = currentLayer(s.depth, c);
    const hardness = layer.hardness > 0 ? layer.hardness : 1;
    if (Number.isFinite(layer.endDepth)) {
      const toEnd = (layer.endDepth - s.depth) * hardness;
      if (power >= toEnd) {
        power -= toEnd;
        s.depth = layer.endDepth;
        const next = currentLayer(s.depth, c);
        if (next.id !== layer.id) crossed.push(next.id);
        else break;
        continue;
      }
    }
    s.depth += power / hardness;
    power = 0;
  }
  return crossed;
}

export function unlockedLayers(s: GameState, c: Content): LayerDef[] {
  return c.layers.filter((l) => l.startDepth <= s.depth);
}

export function isUnlocked(u: Unlock | undefined, s: GameState): boolean {
  if (!u) return true;
  if (u.depth !== undefined && !(s.depth >= u.depth)) return false;
  if (u.machine) {
    if (countOf(s, u.machine.id) < u.machine.count) return false;
  }
  if (u.blueprintUpgrade !== undefined && !s.blueprints.upgrades.includes(u.blueprintUpgrade)) {
    return false;
  }
  if (u.achievements !== undefined && s.achievements.length < u.achievements) return false;
  if (u.relocations !== undefined && !(s.stats.relocations >= u.relocations)) return false;
  return true;
}
