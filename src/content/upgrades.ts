import { machines } from "./machines";
import { textKeys } from "./text-keys";
import type { Effect, Stage, Unlock, UpgradeDef } from "./types";

/** 強化1つ。文言は upgrade.<id>.name・desc。 */
function up(id: string, cost: number, unlock: Unlock, effects: Effect[]): UpgradeDef {
  return { id, ...textKeys("upgrade", id), cost, unlock, effects };
}

/** 機械 machine の生産を2倍にする強化。深さ depth に着き、その機械が count 台そろうと開く。 */
function doubles(
  id: string,
  machine: string,
  { cost, depth, count }: { cost: number; depth: number; count: number },
): UpgradeDef {
  return up(id, cost, { depth, machine: { id: machine, count } }, [
    { target: { kind: "machine", id: machine }, mul: 2 },
  ]);
}

/** 熟練の強化を出す工程（Ruling AX）。 */
const MASTERY_STAGES: readonly Stage[] = ["mine", "transport", "smelt", "ship"];
/** 熟練 I..V が開く、その工程の機械の台数分（機械の索引から）と値段。 */
const MASTERY = [
  { count: 50, cost: 1e9 },
  { count: 100, cost: 1e11 },
  { count: 200, cost: 1e13 },
  { count: 400, cost: 1e15 },
  { count: 800, cost: 1e17 },
];
/** 工場の改革 I..V（global-4..8）の値段。 */
const REFORM_COSTS = [1e11, 1e13, 1e15, 1e17, 1e19];

/**
 * Cookie Clicker 型の高価な倍率の強化（Ruling AX）。どれも2周目から（移転1回）で、それまでは
 * 「？？？」の一覧にも出さない（hidden）。はじめの72時間のバランスには入らない。
 * - 熟練 I..V（<工程>-master-1..5）：その工程の機械 ×1.5。その工程の機械が 50/100/200/400/800 台で開く。
 * - 工場の改革 I..V（global-4..8）：全体 ×1.1。深さ 1200 m で開く。
 */
function expensiveUpgrades(): UpgradeDef[] {
  const masteries = MASTERY_STAGES.flatMap((stage) => {
    const types = machines.filter((m) => m.stage === stage).map((m) => m.id);
    return MASTERY.map(({ count, cost }, i) =>
      up(
        `${stage}-master-${i + 1}`,
        cost,
        { relocations: 1, stageUnits: { stage, types, count }, hidden: true },
        [{ target: { kind: "stage", stage }, mul: 1.5 }],
      ),
    );
  });
  const reforms = REFORM_COSTS.map((cost, i) =>
    up(`global-${i + 4}`, cost, { relocations: 1, depth: 1200, hidden: true }, [
      { target: { kind: "global" }, mul: 1.1 },
    ]),
  );
  return [...masteries, ...reforms];
}

export const upgrades: UpgradeDef[] = [
  doubles("drill-1", "drill", { cost: 100, depth: 0, count: 1 }),
  doubles("drill-2", "drill", { cost: 1_000, depth: 0, count: 10 }),
  doubles("drill-3", "drill", { cost: 20_000, depth: 50, count: 30 }),
  doubles("belt-1", "belt", { cost: 500, depth: 0, count: 1 }),
  doubles("belt-2", "belt", { cost: 10_000, depth: 0, count: 10 }),
  doubles("depot-1", "ship-depot", { cost: 800, depth: 0, count: 1 }),
  doubles("depot-2", "ship-depot", { cost: 12_000, depth: 0, count: 10 }),
  doubles("smelter-1", "smelter", { cost: 3_000, depth: 50, count: 1 }),
  doubles("smelter-2", "smelter", { cost: 60_000, depth: 50, count: 10 }),
  doubles("digger-1", "digger", { cost: 1_000, depth: 0, count: 1 }),
  doubles("digger-2", "digger", { cost: 50_000, depth: 50, count: 10 }),
  doubles("drill-fast-1", "drill-fast", { cost: 30_000, depth: 150, count: 1 }),
  doubles("drill-fast-2", "drill-fast", { cost: 600_000, depth: 150, count: 10 }),
  doubles("cart-1", "cart", { cost: 40_000, depth: 150, count: 1 }),
  doubles("cart-2", "cart", { cost: 800_000, depth: 150, count: 10 }),
  doubles("sorter-1", "sorter", { cost: 500_000, depth: 300, count: 1 }),
  doubles("elevator-1", "elevator", { cost: 800_000, depth: 300, count: 1 }),
  doubles("blast-1", "blast-furnace", { cost: 60_000_000, depth: 800, count: 1 }),
  doubles("coal-1", "gen-coal", { cost: 5_000, depth: 50, count: 1 }),
  doubles("coal-2", "gen-coal", { cost: 100_000, depth: 50, count: 10 }),
  up("stage-mine", 200_000, { depth: 150 }, [
    { target: { kind: "stage", stage: "mine" }, mul: 1.5 },
  ]),
  up("stage-transport", 300_000, { depth: 300 }, [
    { target: { kind: "stage", stage: "transport" }, mul: 1.5 },
  ]),
  up("stage-smelt", 2_000_000, { depth: 500 }, [
    { target: { kind: "stage", stage: "smelt" }, mul: 1.5 },
  ]),
  up("stage-ship", 5_000_000, { depth: 500 }, [
    { target: { kind: "stage", stage: "ship" }, mul: 1.5 },
  ]),
  up("global-1", 100_000, { depth: 300 }, [{ target: { kind: "global" }, mul: 1.1 }]),
  up("global-2", 5_000_000, { depth: 800 }, [{ target: { kind: "global" }, mul: 1.15 }]),
  up("global-3", 500_000_000, { depth: 1200 }, [{ target: { kind: "global" }, mul: 1.25 }]),
  up("power-1", 20_000, { depth: 50 }, [{ target: { kind: "powerUse" }, mul: 0.9 }]),
  up("power-2", 2_000_000, { depth: 500 }, [{ target: { kind: "powerUse" }, mul: 0.85 }]),
  up("power-3", 200_000_000, { depth: 1200 }, [{ target: { kind: "powerUse" }, mul: 0.8 }]),
  up("click-1", 150, { depth: 0 }, [{ target: { kind: "click" }, mul: 2 }]),
  up("click-2", 20_000, { depth: 150 }, [{ target: { kind: "click" }, mul: 3 }]),
  up("click-3", 3_000_000, { depth: 500 }, [{ target: { kind: "click" }, mul: 5 }]),
  up("click-4", 500_000_000, { depth: 1200 }, [{ target: { kind: "click" }, mul: 10 }]),
  up("fever-long", 50_000, { depth: 150 }, [{ target: { kind: "feverDuration" }, mul: 2 }]),
  up("fever-often", 2_000_000, { depth: 500 }, [{ target: { kind: "feverInterval" }, mul: 0.5 }]),
  up("kitten-1", 50_000, { achievements: 5 }, [
    { target: { kind: "global" }, mul: 1, perMilk: 0.1 },
  ]),
  up("kitten-2", 5_000_000, { achievements: 10 }, [
    { target: { kind: "global" }, mul: 1, perMilk: 0.125 },
  ]),
  up("kitten-3", 500_000_000, { achievements: 15 }, [
    { target: { kind: "global" }, mul: 1, perMilk: 0.15 },
  ]),
  up("kitten-4", 50_000_000_000, { achievements: 20 }, [
    { target: { kind: "global" }, mul: 1, perMilk: 0.175 },
  ]),
  up("kitten-5", 500_000_000_000_000, { achievements: 30 }, [
    { target: { kind: "global" }, mul: 1, perMilk: 0.2 },
  ]),
  up("offline-1", 1_000_000, { depth: 300 }, [{ target: { kind: "offlineCap" }, mul: 1.5 }]),
  up("offline-2", 100_000_000, { depth: 1200 }, [{ target: { kind: "offlineCap" }, mul: 2 }]),
  up("alloy-plating", 2_000_000_000, { depth: 1200, blueprintUpgrade: "bp-alloy-lab" }, [
    { target: { kind: "global" }, mul: 1.5 },
  ]),
  ...expensiveUpgrades(),
];
