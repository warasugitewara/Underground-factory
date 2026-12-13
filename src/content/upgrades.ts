import { machines } from "./machines";
import type { Stage, UpgradeDef } from "./types";

/** 熟練の強化を出す工程（Ruling AX）。 */
export const MASTERY_STAGES = [
  "mine",
  "transport",
  "smelt",
  "ship",
] as const satisfies readonly Stage[];
/** 熟練 I..V の、その工程の機械の台数分（機械の索引から）と値段。 */
const MASTERY_UNITS = [50, 100, 200, 400, 800] as const;
const MASTERY_COSTS = [1e9, 1e11, 1e13, 1e15, 1e17] as const;
/** 工場の改革 I..V（global-4..8）の値段。 */
const REFORM_COSTS = [1e11, 1e13, 1e15, 1e17, 1e19] as const;

/**
 * Cookie Clicker 型の高価な倍率の強化（Ruling AX）。どれも2周目から（移転1回）で、それまでは
 * 「？？？」の一覧にも出さない（hidden）。はじめの72時間のバランスには入らない。
 * - 熟練 I..V（<工程>-master-1..5）：その工程の機械 ×1.5。その工程の機械が 50/100/200/400/800 台で開く。
 * - 工場の改革 I..V（global-4..8）：全体 ×1.1。深さ 1200 m で開く。
 */
function expensiveUpgrades(): UpgradeDef[] {
  const out: UpgradeDef[] = [];
  for (const stage of MASTERY_STAGES) {
    const types = machines.filter((m) => m.stage === stage).map((m) => m.id);
    MASTERY_UNITS.forEach((count, i) => {
      const id = `${stage}-master-${i + 1}`;
      out.push({
        id,
        nameKey: `upgrade.${id}.name`,
        descKey: `upgrade.${id}.desc`,
        cost: MASTERY_COSTS[i]!,
        unlock: { relocations: 1, stageUnits: { stage, types, count }, hidden: true },
        effects: [{ target: { kind: "stage", stage }, mul: 1.5 }],
      });
    });
  }
  REFORM_COSTS.forEach((cost, i) => {
    const id = `global-${i + 4}`;
    out.push({
      id,
      nameKey: `upgrade.${id}.name`,
      descKey: `upgrade.${id}.desc`,
      cost,
      unlock: { relocations: 1, depth: 1200, hidden: true },
      effects: [{ target: { kind: "global" }, mul: 1.1 }],
    });
  });
  return out;
}

export const upgrades: UpgradeDef[] = [
  {
    id: "drill-1",
    nameKey: "upgrade.drill-1.name",
    descKey: "upgrade.drill-1.desc",
    cost: 100,
    unlock: { depth: 0, machine: { id: "drill", count: 1 } },
    effects: [{ target: { kind: "machine", id: "drill" }, mul: 2 }],
  },
  {
    id: "drill-2",
    nameKey: "upgrade.drill-2.name",
    descKey: "upgrade.drill-2.desc",
    cost: 1000,
    unlock: { depth: 0, machine: { id: "drill", count: 10 } },
    effects: [{ target: { kind: "machine", id: "drill" }, mul: 2 }],
  },
  {
    id: "drill-3",
    nameKey: "upgrade.drill-3.name",
    descKey: "upgrade.drill-3.desc",
    cost: 20000,
    unlock: { depth: 50, machine: { id: "drill", count: 30 } },
    effects: [{ target: { kind: "machine", id: "drill" }, mul: 2 }],
  },
  {
    id: "belt-1",
    nameKey: "upgrade.belt-1.name",
    descKey: "upgrade.belt-1.desc",
    cost: 500,
    unlock: { depth: 0, machine: { id: "belt", count: 1 } },
    effects: [{ target: { kind: "machine", id: "belt" }, mul: 2 }],
  },
  {
    id: "belt-2",
    nameKey: "upgrade.belt-2.name",
    descKey: "upgrade.belt-2.desc",
    cost: 10000,
    unlock: { depth: 0, machine: { id: "belt", count: 10 } },
    effects: [{ target: { kind: "machine", id: "belt" }, mul: 2 }],
  },
  {
    id: "depot-1",
    nameKey: "upgrade.depot-1.name",
    descKey: "upgrade.depot-1.desc",
    cost: 800,
    unlock: { depth: 0, machine: { id: "ship-depot", count: 1 } },
    effects: [{ target: { kind: "machine", id: "ship-depot" }, mul: 2 }],
  },
  {
    id: "depot-2",
    nameKey: "upgrade.depot-2.name",
    descKey: "upgrade.depot-2.desc",
    cost: 12000,
    unlock: { depth: 0, machine: { id: "ship-depot", count: 10 } },
    effects: [{ target: { kind: "machine", id: "ship-depot" }, mul: 2 }],
  },
  {
    id: "smelter-1",
    nameKey: "upgrade.smelter-1.name",
    descKey: "upgrade.smelter-1.desc",
    cost: 3000,
    unlock: { depth: 50, machine: { id: "smelter", count: 1 } },
    effects: [{ target: { kind: "machine", id: "smelter" }, mul: 2 }],
  },
  {
    id: "smelter-2",
    nameKey: "upgrade.smelter-2.name",
    descKey: "upgrade.smelter-2.desc",
    cost: 60000,
    unlock: { depth: 50, machine: { id: "smelter", count: 10 } },
    effects: [{ target: { kind: "machine", id: "smelter" }, mul: 2 }],
  },
  {
    id: "digger-1",
    nameKey: "upgrade.digger-1.name",
    descKey: "upgrade.digger-1.desc",
    cost: 1000,
    unlock: { depth: 0, machine: { id: "digger", count: 1 } },
    effects: [{ target: { kind: "machine", id: "digger" }, mul: 2 }],
  },
  {
    id: "digger-2",
    nameKey: "upgrade.digger-2.name",
    descKey: "upgrade.digger-2.desc",
    cost: 50000,
    unlock: { depth: 50, machine: { id: "digger", count: 10 } },
    effects: [{ target: { kind: "machine", id: "digger" }, mul: 2 }],
  },
  {
    id: "drill-fast-1",
    nameKey: "upgrade.drill-fast-1.name",
    descKey: "upgrade.drill-fast-1.desc",
    cost: 30000,
    unlock: { depth: 150, machine: { id: "drill-fast", count: 1 } },
    effects: [{ target: { kind: "machine", id: "drill-fast" }, mul: 2 }],
  },
  {
    id: "drill-fast-2",
    nameKey: "upgrade.drill-fast-2.name",
    descKey: "upgrade.drill-fast-2.desc",
    cost: 600000,
    unlock: { depth: 150, machine: { id: "drill-fast", count: 10 } },
    effects: [{ target: { kind: "machine", id: "drill-fast" }, mul: 2 }],
  },
  {
    id: "cart-1",
    nameKey: "upgrade.cart-1.name",
    descKey: "upgrade.cart-1.desc",
    cost: 40000,
    unlock: { depth: 150, machine: { id: "cart", count: 1 } },
    effects: [{ target: { kind: "machine", id: "cart" }, mul: 2 }],
  },
  {
    id: "cart-2",
    nameKey: "upgrade.cart-2.name",
    descKey: "upgrade.cart-2.desc",
    cost: 800000,
    unlock: { depth: 150, machine: { id: "cart", count: 10 } },
    effects: [{ target: { kind: "machine", id: "cart" }, mul: 2 }],
  },
  {
    id: "sorter-1",
    nameKey: "upgrade.sorter-1.name",
    descKey: "upgrade.sorter-1.desc",
    cost: 500000,
    unlock: { depth: 300, machine: { id: "sorter", count: 1 } },
    effects: [{ target: { kind: "machine", id: "sorter" }, mul: 2 }],
  },
  {
    id: "elevator-1",
    nameKey: "upgrade.elevator-1.name",
    descKey: "upgrade.elevator-1.desc",
    cost: 800000,
    unlock: { depth: 300, machine: { id: "elevator", count: 1 } },
    effects: [{ target: { kind: "machine", id: "elevator" }, mul: 2 }],
  },
  {
    id: "blast-1",
    nameKey: "upgrade.blast-1.name",
    descKey: "upgrade.blast-1.desc",
    cost: 60000000,
    unlock: { depth: 800, machine: { id: "blast-furnace", count: 1 } },
    effects: [{ target: { kind: "machine", id: "blast-furnace" }, mul: 2 }],
  },
  {
    id: "coal-1",
    nameKey: "upgrade.coal-1.name",
    descKey: "upgrade.coal-1.desc",
    cost: 5000,
    unlock: { depth: 50, machine: { id: "gen-coal", count: 1 } },
    effects: [{ target: { kind: "machine", id: "gen-coal" }, mul: 2 }],
  },
  {
    id: "coal-2",
    nameKey: "upgrade.coal-2.name",
    descKey: "upgrade.coal-2.desc",
    cost: 100000,
    unlock: { depth: 50, machine: { id: "gen-coal", count: 10 } },
    effects: [{ target: { kind: "machine", id: "gen-coal" }, mul: 2 }],
  },
  {
    id: "stage-mine",
    nameKey: "upgrade.stage-mine.name",
    descKey: "upgrade.stage-mine.desc",
    cost: 200000,
    unlock: { depth: 150 },
    effects: [{ target: { kind: "stage", stage: "mine" }, mul: 1.5 }],
  },
  {
    id: "stage-transport",
    nameKey: "upgrade.stage-transport.name",
    descKey: "upgrade.stage-transport.desc",
    cost: 300000,
    unlock: { depth: 300 },
    effects: [{ target: { kind: "stage", stage: "transport" }, mul: 1.5 }],
  },
  {
    id: "stage-smelt",
    nameKey: "upgrade.stage-smelt.name",
    descKey: "upgrade.stage-smelt.desc",
    cost: 2000000,
    unlock: { depth: 500 },
    effects: [{ target: { kind: "stage", stage: "smelt" }, mul: 1.5 }],
  },
  {
    id: "stage-ship",
    nameKey: "upgrade.stage-ship.name",
    descKey: "upgrade.stage-ship.desc",
    cost: 5000000,
    unlock: { depth: 500 },
    effects: [{ target: { kind: "stage", stage: "ship" }, mul: 1.5 }],
  },
  {
    id: "global-1",
    nameKey: "upgrade.global-1.name",
    descKey: "upgrade.global-1.desc",
    cost: 100000,
    unlock: { depth: 300 },
    effects: [{ target: { kind: "global" }, mul: 1.1 }],
  },
  {
    id: "global-2",
    nameKey: "upgrade.global-2.name",
    descKey: "upgrade.global-2.desc",
    cost: 5000000,
    unlock: { depth: 800 },
    effects: [{ target: { kind: "global" }, mul: 1.15 }],
  },
  {
    id: "global-3",
    nameKey: "upgrade.global-3.name",
    descKey: "upgrade.global-3.desc",
    cost: 500000000,
    unlock: { depth: 1200 },
    effects: [{ target: { kind: "global" }, mul: 1.25 }],
  },
  {
    id: "power-1",
    nameKey: "upgrade.power-1.name",
    descKey: "upgrade.power-1.desc",
    cost: 20000,
    unlock: { depth: 50 },
    effects: [{ target: { kind: "powerUse" }, mul: 0.9 }],
  },
  {
    id: "power-2",
    nameKey: "upgrade.power-2.name",
    descKey: "upgrade.power-2.desc",
    cost: 2000000,
    unlock: { depth: 500 },
    effects: [{ target: { kind: "powerUse" }, mul: 0.85 }],
  },
  {
    id: "power-3",
    nameKey: "upgrade.power-3.name",
    descKey: "upgrade.power-3.desc",
    cost: 200000000,
    unlock: { depth: 1200 },
    effects: [{ target: { kind: "powerUse" }, mul: 0.8 }],
  },
  {
    id: "click-1",
    nameKey: "upgrade.click-1.name",
    descKey: "upgrade.click-1.desc",
    cost: 150,
    unlock: { depth: 0 },
    effects: [{ target: { kind: "click" }, mul: 2 }],
  },
  {
    id: "click-2",
    nameKey: "upgrade.click-2.name",
    descKey: "upgrade.click-2.desc",
    cost: 20000,
    unlock: { depth: 150 },
    effects: [{ target: { kind: "click" }, mul: 3 }],
  },
  {
    id: "click-3",
    nameKey: "upgrade.click-3.name",
    descKey: "upgrade.click-3.desc",
    cost: 3000000,
    unlock: { depth: 500 },
    effects: [{ target: { kind: "click" }, mul: 5 }],
  },
  {
    id: "click-4",
    nameKey: "upgrade.click-4.name",
    descKey: "upgrade.click-4.desc",
    cost: 500000000,
    unlock: { depth: 1200 },
    effects: [{ target: { kind: "click" }, mul: 10 }],
  },
  {
    id: "fever-long",
    nameKey: "upgrade.fever-long.name",
    descKey: "upgrade.fever-long.desc",
    cost: 50_000,
    unlock: { depth: 150 },
    effects: [{ target: { kind: "feverDuration" }, mul: 2 }],
  },
  {
    id: "fever-often",
    nameKey: "upgrade.fever-often.name",
    descKey: "upgrade.fever-often.desc",
    cost: 2_000_000,
    unlock: { depth: 500 },
    effects: [{ target: { kind: "feverInterval" }, mul: 0.5 }],
  },
  {
    id: "kitten-1",
    nameKey: "upgrade.kitten-1.name",
    descKey: "upgrade.kitten-1.desc",
    cost: 50_000,
    unlock: { achievements: 5 },
    effects: [{ target: { kind: "global" }, mul: 1, perMilk: 0.1 }],
  },
  {
    id: "kitten-2",
    nameKey: "upgrade.kitten-2.name",
    descKey: "upgrade.kitten-2.desc",
    cost: 5_000_000,
    unlock: { achievements: 10 },
    effects: [{ target: { kind: "global" }, mul: 1, perMilk: 0.125 }],
  },
  {
    id: "kitten-3",
    nameKey: "upgrade.kitten-3.name",
    descKey: "upgrade.kitten-3.desc",
    cost: 500_000_000,
    unlock: { achievements: 15 },
    effects: [{ target: { kind: "global" }, mul: 1, perMilk: 0.15 }],
  },
  {
    id: "kitten-4",
    nameKey: "upgrade.kitten-4.name",
    descKey: "upgrade.kitten-4.desc",
    cost: 50_000_000_000,
    unlock: { achievements: 20 },
    effects: [{ target: { kind: "global" }, mul: 1, perMilk: 0.175 }],
  },
  {
    id: "kitten-5",
    nameKey: "upgrade.kitten-5.name",
    descKey: "upgrade.kitten-5.desc",
    cost: 500_000_000_000_000,
    unlock: { achievements: 30 },
    effects: [{ target: { kind: "global" }, mul: 1, perMilk: 0.2 }],
  },
  {
    id: "offline-1",
    nameKey: "upgrade.offline-1.name",
    descKey: "upgrade.offline-1.desc",
    cost: 1000000,
    unlock: { depth: 300 },
    effects: [{ target: { kind: "offlineCap" }, mul: 1.5 }],
  },
  {
    id: "offline-2",
    nameKey: "upgrade.offline-2.name",
    descKey: "upgrade.offline-2.desc",
    cost: 100000000,
    unlock: { depth: 1200 },
    effects: [{ target: { kind: "offlineCap" }, mul: 2 }],
  },
  {
    id: "alloy-plating",
    nameKey: "upgrade.alloy-plating.name",
    descKey: "upgrade.alloy-plating.desc",
    cost: 2000000000,
    unlock: { depth: 1200, blueprintUpgrade: "bp-alloy-lab" },
    effects: [{ target: { kind: "global" }, mul: 1.5 }],
  },
  ...expensiveUpgrades(),
];
