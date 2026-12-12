import { BALANCE } from "../content";
import type { Content, Effect, EffectTarget } from "../content";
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
 * 買って得た永続効果（アップグレード・猫の強化・設計図アップグレード・機械レベル）。collectEffects の前半。
 * ミルクに比例する効果（perMilk）は、ここでいまのミルクの倍率に直す（perMilk は目印として残す）。
 */
export function purchasedEffects(s: GameState, c: Content): Effect[] {
  const out: Effect[] = [];
  const m = milk(s);
  const own = (ids: string[], defs: { id: string; effects: Effect[] }[]) => {
    for (const id of ids) {
      const d = defs.find((x) => x.id === id);
      if (!d) continue;
      for (const e of d.effects) {
        out.push(e.perMilk === undefined ? e : { ...e, mul: e.mul * (1 + m * e.perMilk) });
      }
    }
  };
  own(s.upgrades, c.upgrades);
  own(s.cat.upgrades, c.catUpgrades);
  own(s.blueprints.upgrades, c.blueprintUpgrades);
  // 部品の強化（I6）：お金と部品で買う強化。ふつうの強化と同じく効く
  own(s.craft.upgrades, c.partUpgrades);
  for (const [id, lvl] of Object.entries(s.machineLevels)) {
    if (lvl > 0) out.push({ target: { kind: "machine", id }, mul: 1 + 0.01 * lvl });
  }
  return out;
}

export function collectEffects(s: GameState, c: Content): Effect[] {
  const out = purchasedEffects(s, c);
  if (s.blueprints.total > 0) {
    out.push({ target: { kind: "global" }, mul: 1 + 0.01 * s.blueprints.total });
  }
  if (s.achievements.length > 0) {
    out.push({
      target: { kind: "global" },
      mul: 1 + BALANCE.achievementBonus * s.achievements.length,
    });
  }
  // 季節の鉱石（C13）：見つけた数だけ全体の生産が上がる（移転しても残る）
  const ores = seasonOreCount(s, c);
  if (ores > 0) out.push({ target: { kind: "global" }, mul: 1 + BALANCE.season.oreBonus * ores });
  if (isCatHappy(s)) {
    out.push({
      target: { kind: "global" },
      mul: 1 + BALANCE.catBonusPct * mult(out, { kind: "catBonus" }),
    });
  }
  for (const f of s.fever.active) {
    if (f.endsAt <= s.now) continue;
    if (f.kind === "frenzy") out.push({ target: { kind: "global" }, mul: 7 });
    else if (f.kind === "drillRush") out.push({ target: { kind: "click" }, mul: 20 });
  }
  // 工程スペシャル：引いたときの台数で決まった、全体の生産の倍率（工程ちがいは掛け合わせる＝コンボ）
  for (const sp of s.fever.specials) {
    if (sp.endsAt > s.now) out.push({ target: { kind: "global" }, mul: sp.mul });
  }
  return out;
}

export function globalMultiplier(s: GameState, c: Content): number {
  return mult(collectEffects(s, c), { kind: "global" });
}
