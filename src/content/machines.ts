import { layers } from "./layers";
import { byId } from "./lookup";
import { ORE_LAB_ID } from "./process";
import { textKeys } from "./text-keys";
import type { MachineDef, Placement, Stage, Unlock } from "./types";

/** 置き場は工程で決まる：掘削は最前線、出荷と猫は地上、ほかは層の中。 */
const PLACEMENT: Record<Stage, Placement> = {
  dig: "frontier",
  mine: "layer",
  transport: "layer",
  process: "layer",
  material: "layer",
  smelt: "layer",
  power: "layer",
  ship: "surface",
  cat: "surface",
};

/** 機械ごとに書くもの。ほかは machine() が id と工程から決める。 */
type MachineRow = Omit<
  MachineDef,
  "id" | "nameKey" | "descKey" | "placement" | "costGrowth" | "sprite"
> & { sprite?: string };

/** 機械1種類。文言は machine.<id>.name・desc、絵は（書かなければ）id と同じ名前。 */
function machine(id: string, row: MachineRow): MachineDef {
  return {
    id,
    ...textKeys("machine", id),
    placement: PLACEMENT[row.stage],
    costGrowth: 1.15,
    sprite: id,
    ...row,
  };
}

/** 層の定義（その層にだけ置く機械の、値段と解放の深さに使う）。 */
const layer = (id: string) => byId(layers, id)!;
/** 鉱石処理の機械：設計図の「鉱石処理の研究」で開く。開くまでは未解放の一覧にも出さない。 */
const ORE_LAB: Unlock = { blueprintUpgrade: ORE_LAB_ID, hidden: true };
// output: mine/transport/smelt/ship/process=個/秒, power=発電量, dig=掘削力/秒, cat=1, material=材料/秒
export const machines: MachineDef[] = [
  // dig (frontier)
  machine("digger", {
    stage: "dig",
    unlock: { depth: 0 },
    baseCost: 100,
    output: 0.01,
    powerUse: 0,
  }),
  machine("heavy-digger", {
    stage: "dig",
    unlock: { depth: 150, machine: { id: "digger", count: 5 } },
    baseCost: 15_000,
    output: 0.125,
    powerUse: 2,
    sprite: "digger",
  }),
  // mine
  machine("drill", {
    stage: "mine",
    unlock: { depth: 0 },
    baseCost: 15,
    output: 1,
    powerUse: 0,
  }),
  machine("drill-fast", {
    stage: "mine",
    unlock: { depth: 150, machine: { id: "drill", count: 5 } },
    baseCost: 2_500,
    output: 12,
    powerUse: 4,
  }),
  machine("ancient-machine", {
    stage: "mine",
    unlock: { depth: 1200 },
    // 遺跡専用だが、ほかの採掘機と同じく遺跡の倍率をそのまま払う（遺物の売値で元が取れる）
    baseCost: 800_000,
    output: 400,
    powerUse: 120,
    homeLayer: "ruins",
  }),
  // transport
  machine("belt", {
    stage: "transport",
    unlock: { depth: 0 },
    baseCost: 60,
    output: 3,
    powerUse: 0,
  }),
  machine("cart", {
    stage: "transport",
    unlock: { depth: 150 },
    baseCost: 3_000,
    output: 40,
    powerUse: 3,
  }),
  machine("elevator", {
    stage: "transport",
    unlock: { depth: 300 },
    baseCost: 50_000,
    output: 300,
    powerUse: 15,
  }),
  // smelt
  machine("smelter", {
    stage: "smelt",
    unlock: { depth: 50 },
    baseCost: 400,
    output: 4,
    powerUse: 2,
  }),
  machine("sorter", {
    stage: "smelt",
    unlock: { depth: 300 },
    baseCost: 40_000,
    output: 60,
    powerUse: 8,
  }),
  machine("blast-furnace", {
    stage: "smelt",
    unlock: { depth: 800 },
    baseCost: 1_000_000,
    output: 800,
    powerUse: 40,
  }),
  // ship (surface)
  machine("ship-depot", {
    stage: "ship",
    unlock: { depth: 0 },
    baseCost: 40,
    output: 6,
    powerUse: 0,
  }),
  machine("hq", {
    stage: "ship",
    unlock: { depth: 300 },
    baseCost: 200_000,
    output: 2_000,
    powerUse: 0,
  }),
  // power
  machine("gen-coal", {
    stage: "power",
    unlock: { depth: 50 },
    baseCost: 250,
    output: 10,
    powerUse: 0,
  }),
  // その層にしか置けない発電機は、置き場の倍率を掛けた値段が元の値段（100_000 G・1_500_000 G）になるように
  // （倍率で石炭発電機より何十倍も割高になり、誰も買わなくなるのを避ける：Ruling AF）
  machine("gen-hydro", {
    stage: "power",
    unlock: { depth: 500 },
    baseCost: 100_000 / layer("lake").costMul,
    output: 200,
    powerUse: 0,
    homeLayer: "lake",
  }),
  machine("gen-geo", {
    stage: "power",
    unlock: { depth: 800 },
    baseCost: 1_500_000 / layer("magma").costMul,
    output: 1_500,
    powerUse: 0,
    homeLayer: "magma",
  }),
  // 鉱石処理（I1・Ruling AV）：設計図の「鉱石処理の研究」で開く。運搬と精錬のあいだで鉱石を処理し、
  // 処理した分の品物の値段を上げる（output は処理できる鉱石の数/秒）
  machine("crusher", {
    stage: "process",
    unlock: ORE_LAB,
    baseCost: 2_000_000,
    output: 4,
    powerUse: 10,
  }),
  machine("washer", {
    stage: "process",
    unlock: ORE_LAB,
    baseCost: 20_000_000,
    output: 3,
    powerUse: 20,
  }),
  machine("chem-plant", {
    stage: "process",
    unlock: ORE_LAB,
    baseCost: 200_000_000,
    output: 2,
    powerUse: 40,
  }),
  machine("crystallizer", {
    stage: "process",
    unlock: ORE_LAB,
    baseCost: 2_000_000_000,
    output: 1,
    powerUse: 80,
  }),
  // 鉱石処理の材料（その層にしか無い資源を使う。作った分は全層で分ける。output は材料の数/秒）。
  // 置き場の倍率を掛けた値段が元の値段になるように（Ruling AF の発電機と同じ）
  machine("pump", {
    stage: "material",
    unlock: { ...ORE_LAB, depth: layer("lake").startDepth },
    baseCost: 20_000_000 / layer("lake").costMul,
    output: 3,
    powerUse: 20,
    homeLayer: "lake",
  }),
  machine("extractor", {
    stage: "material",
    unlock: { ...ORE_LAB, depth: layer("magma").startDepth },
    baseCost: 200_000_000 / layer("magma").costMul,
    output: 2,
    powerUse: 40,
    homeLayer: "magma",
  }),
  machine("catalyst-rig", {
    stage: "material",
    unlock: { ...ORE_LAB, depth: layer("ruins").startDepth },
    baseCost: 2_000_000_000 / layer("ruins").costMul,
    output: 1,
    powerUse: 80,
    homeLayer: "ruins",
  }),
  // cat
  machine("auto-feeder", {
    stage: "cat",
    unlock: { depth: 1200 },
    baseCost: 100_000_000,
    output: 1,
    powerUse: 0,
  }),
];
