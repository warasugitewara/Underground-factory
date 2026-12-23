import type { Content, LayerDef, Unlock } from "../content";
import { countOf } from "./machine-index";
import type { GameState } from "./types";

/** 深さ depth の層（いま掘っている層）。 */
export function currentLayer(depth: number, c: Content): LayerDef {
  let cur = c.layers[0]!;
  for (const l of c.layers) if (l.startDepth <= depth) cur = l;
  return cur;
}

/** 着いた層（内容の順。最後がいま掘っている層）。 */
export function unlockedLayers(s: GameState, c: Content): LayerDef[] {
  return c.layers.filter((l) => l.startDepth <= s.depth);
}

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
  if (u.stageUnits && stageUnits(s, u.stageUnits.types) < u.stageUnits.count) return false;
  return true;
}

/** 種類 types の機械の台数分の合計（機械の索引から）。 */
export function stageUnits(s: GameState, types: readonly string[]): number {
  let n = 0;
  for (const id of types) n += countOf(s, id);
  return n;
}
