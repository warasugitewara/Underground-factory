import { textKeys } from "./text-keys";
import type { Effect, PointUpgradeDef } from "./types";

/** 猫ポイントで買う強化1つ。文言は cat.<id>.name・desc。 */
const up = (id: string, cost: number, effects: Effect[]): PointUpgradeDef => ({
  id,
  ...textKeys("cat", id),
  cost,
  effects,
});

export const catUpgrades: PointUpgradeDef[] = [
  up("cat-bonus-1", 3, [{ target: { kind: "catBonus" }, mul: 1.5 }]),
  up("cat-bonus-2", 8, [{ target: { kind: "catBonus" }, mul: 2 }]),
  up("cat-bonus-3", 20, [{ target: { kind: "catBonus" }, mul: 3 }]),
  up("cat-mood-1", 2, [{ target: { kind: "catMoodDecay" }, mul: 0.8 }]),
  up("cat-mood-2", 6, [{ target: { kind: "catMoodDecay" }, mul: 0.6 }]),
  up("cat-mood-3", 25, [{ target: { kind: "catMoodDecay" }, mul: 0.5 }]),
  up("cat-point-1", 5, [{ target: { kind: "catPointRate" }, mul: 1.5 }]),
  up("cat-point-2", 15, [{ target: { kind: "catPointRate" }, mul: 2 }]),
  up("cat-fever", 10, [{ target: { kind: "feverDuration" }, mul: 1.5 }]),
  up("cat-global", 12, [{ target: { kind: "global" }, mul: 1.05 }]),
];
