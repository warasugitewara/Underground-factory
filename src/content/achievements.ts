import { comboCount } from "../core/combo";
import { machineIndex, unitTotal } from "../core/machine-index";
import { ratesFor } from "../core/rates";
import type { GameState } from "../core/types";
import { ORE_LAB_ID, PROCESS_CHAIN } from "./process";
import { seasons } from "./seasons";
import type { AchievementDef, AchievementUnit, Content, Unlock } from "./types";

/** 「value が need 以上」で取れる実績。goal があるので、一覧に進み具合を出せる。 */
function reach(
  id: string,
  value: (s: GameState) => number,
  need: number,
  unit: AchievementUnit,
): AchievementDef {
  return {
    id,
    nameKey: `ach.${id}.name`,
    descKey: `ach.${id}.desc`,
    check: (s) => value(s) >= need,
    goal: { value, need, unit },
  };
}

/** 数で測れない（1度きりの）実績。requires は一覧に出す条件（AchievementDef.requires）。 */
function once(
  id: string,
  check: (s: GameState, c: Content) => boolean,
  requires?: Unlock,
): AchievementDef {
  return {
    id,
    nameKey: `ach.${id}.name`,
    descKey: `ach.${id}.desc`,
    check,
    ...(requires ? { requires } : {}),
  };
}

const earned = (s: GameState) => s.earnedAllTime;
const depth = (s: GameState) => s.depth;
// 台数分（改良型は10台、上位型は100台と数える。まとめても減らない）
const machines = (s: GameState) => unitTotal(s);
/** 上位型の機械がどこかにあるか（索引から：機械の一覧はなめない）。 */
function hasTier3(s: GameState): boolean {
  for (const byLayer of machineIndex(s).tiered.values()) {
    for (const [, t3] of byLayer.values()) if (t3 > 0) return true;
  }
  return false;
}
const clicks = (s: GameState) => s.stats.clicks;
const blueprints = (s: GameState) => s.blueprints.total;
const fevers = (s: GameState) => s.stats.feversClaimed;
const upgrades = (s: GameState) => s.upgrades.length;
const ore = (s: GameState) => s.oreMinedAllTime;
const playMs = (s: GameState) => s.stats.playMs;
const ORE_LAB: Unlock = { blueprintUpgrade: ORE_LAB_ID };
const SECOND_RUN: Unlock = { relocations: 1 };
/**
 * 鉱石処理の機械（stage "process"）がどこかにあるか（索引から）。鉱石処理の研究が無ければ置けないので、
 * 研究の前は索引を引かない（毎ティックの判定を軽く）。
 */
function hasProcess(s: GameState, c: Content): boolean {
  if (!s.blueprints.upgrades.includes(ORE_LAB_ID)) return false;
  const totals = machineIndex(s).totals;
  return c.machines.some((d) => d.stage === "process" && (totals.get(d.id) ?? 0) > 0);
}
/**
 * どこかの層で、最後の段（値段×5）まで処理した鉱石を出荷している。最後の段の機械が無ければ
 * レートを見ない。
 */
function processedFull(s: GameState, c: Content): boolean {
  if (!s.blueprints.upgrades.includes(ORE_LAB_ID)) return false;
  const last = PROCESS_CHAIN.at(-1)!.machine;
  if (!((machineIndex(s).totals.get(last) ?? 0) > 0)) return false;
  return ratesFor(s, c).lines.some((l) => (l.process?.stages.at(-1)?.flow ?? 0) > 0);
}

// 並びは種類ごと（一覧もこの順に出す）
export const achievements: AchievementDef[] = [
  reach("earn-1k", earned, 1e3, "money"),
  reach("earn-1m", earned, 1e6, "money"),
  reach("earn-1b", earned, 1e9, "money"),
  reach("earn-1t", earned, 1e12, "money"),
  reach("depth-50", depth, 50, "depth"),
  reach("depth-150", depth, 150, "depth"),
  reach("depth-300", depth, 300, "depth"),
  reach("depth-500", depth, 500, "depth"),
  reach("depth-800", depth, 800, "depth"),
  reach("depth-1200", depth, 1200, "depth"),
  reach("depth-2000", depth, 2000, "depth"),
  reach("machines-1", machines, 1, "machines"),
  reach("machines-10", machines, 10, "machines"),
  reach("machines-50", machines, 50, "machines"),
  reach("machines-100", machines, 100, "machines"),
  // 機械のティア（I2）：まとめた機械が残っていれば「まとめた」とみなせる（移転で消えても実績は残る）
  once("merge-1", (s) => machineIndex(s).tiered.size > 0),
  once("merge-3", (s) => hasTier3(s)),
  once("overclock-1", (s) => Object.values(s.layerSettings).some((x) => x.overclock)),
  once("module-1", (s) => Object.values(s.layerSettings).some((x) => x.modules.length > 0)),
  // 鉱石処理（I1）
  // 鉱石処理の研究を持つまでは一覧にも出さない（エンドコンテンツ）
  once("process-1", hasProcess, ORE_LAB),
  once("process-5", processedFull, ORE_LAB),
  reach("clicks-1", clicks, 1, "clicks"),
  reach("clicks-100", clicks, 100, "clicks"),
  reach("clicks-1000", clicks, 1000, "clicks"),
  reach("clicks-10000", clicks, 10000, "clicks"),
  once("cat-fed", (s) => s.cat.lastFedAt > 0),
  once("cat-upgrade", (s) => s.cat.upgrades.length >= 1),
  once("relocate-1", (s) => s.stats.relocations >= 1),
  reach("blueprint-1", blueprints, 1, "blueprints"),
  reach("blueprint-10", blueprints, 10, "blueprints"),
  reach("blueprint-100", blueprints, 100, "blueprints"),
  reach("fever-1", fevers, 1, "times"),
  reach("fever-10", fevers, 10, "times"),
  // 判定は毎ティックなので、効果中の工程スペシャルがあれば「引いた」とみなせる
  once("special-1", (s) => s.fever.specials.some((f) => f.endsAt > s.now)),
  once("combo-2", (s) => comboCount(s) >= 2),
  once("combo-3", (s) => comboCount(s) >= 3),
  // 地底のワーム（C6）・季節の鉱石（C13）・部品と自動クラフト（I6）
  reach("worm-1", (s) => s.worms.popped, 1, "times"),
  reach("worm-50", (s) => s.worms.popped, 50, "times"),
  once("worm-gold", (s) => s.worms.goldenPopped >= 1),
  reach("season-1", (s) => s.seasons.found.length, 1, "items"),
  once("season-all", (s) =>
    seasons.some((d) => d.ores.every((id) => s.seasons.found.includes(id))),
  ),
  once("craft-1", (s) => Object.values(s.craft.stock).some((n) => n >= 1)),
  once("craft-upgrade", (s) => s.craft.upgrades.length >= 1),
  // 工場都市（Ruling AW）：2周目からなので、それまでは一覧にも出さない
  once("city-1", (s) => s.city.built >= 1, SECOND_RUN),
  once("city-5", (s, c) => c.city.length > 0 && s.city.built >= c.city.length, SECOND_RUN),
  reach("upgrade-1", upgrades, 1, "items"),
  reach("upgrade-10", upgrades, 10, "items"),
  reach("upgrade-25", upgrades, 25, "items"),
  reach("ore-1m", ore, 1e6, "ore"),
  reach("play-1h", playMs, 3_600_000, "playMs"),
  reach("play-24h", playMs, 86_400_000, "playMs"),
];
