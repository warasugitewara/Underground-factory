import { BALANCE } from "../content";
import type { Content, Effect, EffectTarget } from "../content";
import { cityEffects } from "./city";
import { houseEffects } from "./house";
import { seasonOreCount } from "./season";
import type { GameState } from "./types";

function sameTarget(a: EffectTarget, b: EffectTarget): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "machine" && b.kind === "machine") return a.id === b.id;
  if (a.kind === "stage" && b.kind === "stage") return a.stage === b.stage;
  return true;
}

export function mult(effects: Effect[], target: EffectTarget): number {
  let r = 1;
  for (const e of effects) if (sameTarget(e.target, target)) r *= e.mul;
  return r;
}

export function isCatHappy(s: GameState): boolean {
  return s.cat.mood >= BALANCE.catBonusThreshold;
}

/** 猫のミルク（実績の数 × milkPerAchievement。1 = 100%）。 */
export function milk(s: GameState): number {
  return s.achievements.length * BALANCE.milkPerAchievement;
}

/**
 * 倍率の出どころ（機械の説明の「倍率の内訳」の分け方）。upgrade：アップグレード・設計図アップグレード、
 * level：機械レベル、cat：猫の機嫌のボーナス・猫の強化・子猫（ミルク）、achievement：実績、
 * blueprint：設計図の枚数、season：季節の鉱石、city：工場都市の特典（Ruling AW）、house：家の家具（所持・設置ボーナス）、fever：フィーバー・工程スペシャル。
 */
export type EffectSource =
  | "upgrade"
  | "level"
  | "cat"
  | "achievement"
  | "blueprint"
  | "season"
  | "city"
  | "house"
  | "fever";
export interface SourcedEffect {
  source: EffectSource;
  effect: Effect;
}

/** purchasedEffects の出どころ付き（同じ順・同じ値）。 */
function purchasedSources(s: GameState, c: Content): SourcedEffect[] {
  const out: SourcedEffect[] = [];
  const m = milk(s);
  const own = (ids: string[], defs: { id: string; effects: Effect[] }[], source: EffectSource) => {
    for (const id of ids) {
      const d = defs.find((x) => x.id === id);
      if (!d) continue;
      for (const e of d.effects) {
        if (e.perMilk === undefined) out.push({ source, effect: e });
        // 子猫（ミルクに比例）は猫の分に数える
        else out.push({ source: "cat", effect: { ...e, mul: e.mul * (1 + m * e.perMilk) } });
      }
    }
  };
  own(s.upgrades, c.upgrades, "upgrade");
  own(s.cat.upgrades, c.catUpgrades, "cat");
  own(s.blueprints.upgrades, c.blueprintUpgrades, "upgrade");
  // 部品の強化（I6）：お金と部品で買う強化。ふつうの強化と同じく効く
  own(s.craft.upgrades, c.partUpgrades, "upgrade");
  // 工場都市（Ruling AW）：完成した段階の特典。移転しても残る
  for (const effect of cityEffects(s, c)) out.push({ source: "city", effect });
  // 家の家具：持っている数の所持ボーナスと、枠に置いた家具の設置ボーナス。移転しても残る
  for (const effect of houseEffects(s, c)) out.push({ source: "house", effect });
  for (const [id, lvl] of Object.entries(s.machineLevels)) {
    if (lvl > 0) {
      out.push({
        source: "level",
        effect: { target: { kind: "machine", id }, mul: 1 + 0.01 * lvl },
      });
    }
  }
  return out;
}

/**
 * 買って得た永続効果（アップグレード・猫の強化・設計図アップグレード・機械レベル）。collectEffects の前半。
 * ミルクに比例する効果（perMilk）は、ここでいまのミルクの倍率に直す（perMilk は目印として残す）。
 */
export function purchasedEffects(s: GameState, c: Content): Effect[] {
  return purchasedSources(s, c).map((x) => x.effect);
}

/** collectEffects の出どころ付き（同じ順・同じ値。倍率の内訳はこれを分けて掛ける）。 */
export function effectSources(s: GameState, c: Content): SourcedEffect[] {
  const out = purchasedSources(s, c);
  const global = (source: EffectSource, mul: number) =>
    out.push({ source, effect: { target: { kind: "global" }, mul } });
  if (s.blueprints.total > 0) global("blueprint", 1 + 0.01 * s.blueprints.total);
  if (s.achievements.length > 0) {
    global("achievement", 1 + BALANCE.achievementBonus * s.achievements.length);
  }
  // 季節の鉱石（C13）：見つけた数だけ全体の生産が上がる（移転しても残る）
  const ores = seasonOreCount(s, c);
  if (ores > 0) global("season", 1 + BALANCE.season.oreBonus * ores);
  if (isCatHappy(s)) {
    const bonus = out.map((x) => x.effect);
    global("cat", 1 + BALANCE.catBonusPct * mult(bonus, { kind: "catBonus" }));
  }
  for (const f of s.fever.active) {
    if (f.endsAt <= s.now) continue;
    if (f.kind === "frenzy") global("fever", 7);
    else if (f.kind === "drillRush")
      out.push({ source: "fever", effect: { target: { kind: "click" }, mul: 20 } });
  }
  // 工程スペシャル：引いたときの台数で決まった、全体の生産の倍率（工程ちがいは掛け合わせる＝コンボ）
  for (const sp of s.fever.specials) {
    if (sp.endsAt > s.now) global("fever", sp.mul);
  }
  return out;
}

export function collectEffects(s: GameState, c: Content): Effect[] {
  return effectSources(s, c).map((x) => x.effect);
}

export function globalMultiplier(s: GameState, c: Content): number {
  return mult(collectEffects(s, c), { kind: "global" });
}
