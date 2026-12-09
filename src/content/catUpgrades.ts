import type { PointUpgradeDef } from "./types";

export const catUpgrades: PointUpgradeDef[] = [
  {
    id: "cat-bonus-1",
    nameKey: "cat.cat-bonus-1.name",
    descKey: "cat.cat-bonus-1.desc",
    cost: 3,
    effects: [{ target: { kind: "catBonus" }, mul: 1.5 }],
  },
  {
    id: "cat-bonus-2",
    nameKey: "cat.cat-bonus-2.name",
    descKey: "cat.cat-bonus-2.desc",
    cost: 8,
    effects: [{ target: { kind: "catBonus" }, mul: 2 }],
  },
  {
    id: "cat-bonus-3",
    nameKey: "cat.cat-bonus-3.name",
    descKey: "cat.cat-bonus-3.desc",
    cost: 20,
    effects: [{ target: { kind: "catBonus" }, mul: 3 }],
  },
  {
    id: "cat-mood-1",
    nameKey: "cat.cat-mood-1.name",
    descKey: "cat.cat-mood-1.desc",
    cost: 2,
    effects: [{ target: { kind: "catMoodDecay" }, mul: 0.8 }],
  },
  {
    id: "cat-mood-2",
    nameKey: "cat.cat-mood-2.name",
    descKey: "cat.cat-mood-2.desc",
    cost: 6,
    effects: [{ target: { kind: "catMoodDecay" }, mul: 0.6 }],
  },
  {
    id: "cat-mood-3",
    nameKey: "cat.cat-mood-3.name",
    descKey: "cat.cat-mood-3.desc",
    cost: 25,
    effects: [{ target: { kind: "catMoodDecay" }, mul: 0.5 }],
  },
  {
    id: "cat-point-1",
    nameKey: "cat.cat-point-1.name",
    descKey: "cat.cat-point-1.desc",
    cost: 5,
    effects: [{ target: { kind: "catPointRate" }, mul: 1.5 }],
  },
  {
    id: "cat-point-2",
    nameKey: "cat.cat-point-2.name",
    descKey: "cat.cat-point-2.desc",
    cost: 15,
    effects: [{ target: { kind: "catPointRate" }, mul: 2 }],
  },
  {
    id: "cat-fever",
    nameKey: "cat.cat-fever.name",
    descKey: "cat.cat-fever.desc",
    cost: 10,
    effects: [{ target: { kind: "feverDuration" }, mul: 1.5 }],
  },
  {
    id: "cat-global",
    nameKey: "cat.cat-global.name",
    descKey: "cat.cat-global.desc",
    cost: 12,
    effects: [{ target: { kind: "global" }, mul: 1.05 }],
  },
];
