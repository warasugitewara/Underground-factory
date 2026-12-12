import type { PointUpgradeDef } from "./types";

export const blueprintUpgrades: PointUpgradeDef[] = [
  {
    id: "bp-global",
    nameKey: "bp.bp-global.name",
    descKey: "bp.bp-global.desc",
    cost: 1,
    effects: [{ target: { kind: "global" }, mul: 1.25 }],
  },
  {
    id: "bp-click",
    nameKey: "bp.bp-click.name",
    descKey: "bp.bp-click.desc",
    cost: 3,
    effects: [{ target: { kind: "click" }, mul: 3 }],
  },
  {
    id: "bp-offline",
    nameKey: "bp.bp-offline.name",
    descKey: "bp.bp-offline.desc",
    cost: 5,
    effects: [{ target: { kind: "offlineCap" }, mul: 2 }],
  },
  {
    id: "bp-mine",
    nameKey: "bp.bp-mine.name",
    descKey: "bp.bp-mine.desc",
    cost: 8,
    effects: [{ target: { kind: "stage", stage: "mine" }, mul: 2 }],
  },
  {
    id: "bp-transport",
    nameKey: "bp.bp-transport.name",
    descKey: "bp.bp-transport.desc",
    cost: 8,
    effects: [{ target: { kind: "stage", stage: "transport" }, mul: 2 }],
  },
  {
    id: "bp-smelt",
    nameKey: "bp.bp-smelt.name",
    descKey: "bp.bp-smelt.desc",
    cost: 8,
    effects: [{ target: { kind: "stage", stage: "smelt" }, mul: 2 }],
  },
  {
    id: "bp-ship",
    nameKey: "bp.bp-ship.name",
    descKey: "bp.bp-ship.desc",
    cost: 8,
    effects: [{ target: { kind: "stage", stage: "ship" }, mul: 2 }],
  },
  {
    id: "bp-fever",
    nameKey: "bp.bp-fever.name",
    descKey: "bp.bp-fever.desc",
    cost: 10,
    effects: [{ target: { kind: "feverDuration" }, mul: 2 }],
  },
  {
    id: "bp-power",
    nameKey: "bp.bp-power.name",
    descKey: "bp.bp-power.desc",
    cost: 12,
    effects: [{ target: { kind: "powerUse" }, mul: 0.7 }],
  },
  {
    id: "bp-alloy-lab",
    nameKey: "bp.bp-alloy-lab.name",
    descKey: "bp.bp-alloy-lab.desc",
    cost: 15,
    effects: [{ target: { kind: "stage", stage: "dig" }, mul: 1.5 }],
  },
  // 鉱石処理（I1・Ruling AV）：エンドコンテンツ。1回移転したあとにだけ一覧に出す
  {
    id: "bp-ore-lab",
    nameKey: "bp.bp-ore-lab.name",
    descKey: "bp.bp-ore-lab.desc",
    cost: 20,
    unlock: { relocations: 1, hidden: true },
    effects: [],
  },
];
