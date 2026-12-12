// 部品と自動クラフト（I6、AE2 のパターンと自動クラフトから）。延べ棒から部品を作り、
// お金と部品の両方で買う強化に使う（2つ目のお金のようなもの）。
// いまある機械・強化の値段は変えない（バランスのテストと、遊んでいる途中のセーブを崩さないため）。
import type { PartDef, PartUpgradeDef } from "./types";

/** 下の部品から順に（自動クラフトは上の部品のために下の部品をその場で作る）。 */
export const parts: PartDef[] = [
  { id: "gear", nameKey: "part.gear.name", descKey: "part.gear.desc", layer: "iron", ingots: 10 },
  {
    id: "circuit",
    nameKey: "part.circuit.name",
    descKey: "part.circuit.desc",
    layer: "gold",
    ingots: 10,
    sub: { part: "gear", n: 2 },
  },
  {
    id: "core",
    nameKey: "part.core.name",
    descKey: "part.core.desc",
    layer: "magma",
    ingots: 10,
    sub: { part: "circuit", n: 2 },
  },
];

function up(
  id: string,
  cost: number,
  need: Record<string, number>,
  depth: number,
  effects: PartUpgradeDef["effects"],
): PartUpgradeDef {
  return {
    id,
    nameKey: `partUpgrade.${id}.name`,
    descKey: `partUpgrade.${id}.desc`,
    cost,
    parts: need,
    unlock: { depth },
    effects,
  };
}

export const partUpgrades: PartUpgradeDef[] = [
  up("gear-gearbox", 2_000_000, { gear: 100 }, 150, [
    { target: { kind: "stage", stage: "transport" }, mul: 1.5 },
  ]),
  up("gear-drillhead", 5_000_000, { gear: 300 }, 150, [
    { target: { kind: "stage", stage: "dig" }, mul: 1.5 },
  ]),
  up("circuit-furnace", 200_000_000, { gear: 200, circuit: 100 }, 300, [
    { target: { kind: "stage", stage: "smelt" }, mul: 1.5 },
  ]),
  up("circuit-grid", 1_000_000_000, { circuit: 200 }, 300, [
    { target: { kind: "powerUse" }, mul: 0.8 },
  ]),
  up("core-drill", 500_000_000_000, { circuit: 200, core: 50 }, 800, [
    { target: { kind: "stage", stage: "mine" }, mul: 1.5 },
  ]),
  up("core-reactor", 5_000_000_000_000, { core: 150 }, 800, [
    { target: { kind: "global" }, mul: 1.25 },
  ]),
];
