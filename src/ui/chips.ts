// 左上の効果チップ（いま効いているフィーバー・季節・猫・買った効果など）を作る。純粋（DOM に触らない）。
import { BALANCE, t } from "../content";
import type { Content, EffectTarget } from "../content";
import { specialChipText } from "../content/fever-text";
import { comboCount } from "../core/combo";
import { collectEffects, isCatHappy, mult, purchasedEffects } from "../core/effects";
import { overclockedLayers } from "../core/layer-settings";
import type { GameState } from "../core/types";
import { achievementPct } from "./achievement-list";
import { extraChips } from "./extras-view";
import { nameOf } from "./text";

/** 効果チップはこれ以上並べず、残りを「+N」にまとめる。 */
const MAX_CHIPS = 8;

export type ChipTone = "amber" | "teal" | "warn" | "fever";
export interface Chip {
  key: string;
  label: string;
  tone: ChipTone;
  /** まとめたチップ（「+N」）の中身。 */
  title?: string;
}

/** "0:42" 形式。 */
export function clock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

function targetKey(tg: EffectTarget): string {
  if (tg.kind === "machine") return `machine:${tg.id}`;
  if (tg.kind === "stage") return `stage:${tg.stage}`;
  return tg.kind;
}

function targetName(tg: EffectTarget, c: Content): string {
  if (tg.kind === "machine") return nameOf(c.machines, tg.id);
  if (tg.kind === "stage") return t("ui.target.stage", { stage: t(`stage.${tg.stage}`) });
  return t(`ui.target.${tg.kind}`);
}

/** 倍率を「+25%」「×2.5」「−10%」で表す。 */
function mulLabel(name: string, m: number): string {
  if (m < 1) return t("ui.chip.down", { name, pct: Math.round((1 - m) * 100) });
  if (m >= 2) return t("ui.chip.times", { name, mul: Number(m.toFixed(2)) });
  return t("ui.chip.up", { name, pct: Math.round((m - 1) * 100) });
}

/** 効いているフィーバーと工程スペシャル（残り時間つき）。 */
function feverChips(s: GameState): Chip[] {
  const out: Chip[] = [];
  // 2つ以上のフィーバーが同時に効いていればコンボの札を先頭に
  const combo = comboCount(s);
  if (combo >= 2)
    out.push({ key: "combo", label: t("ui.chip.combo", { n: combo }), tone: "fever" });
  for (const f of s.fever.active) {
    if (f.endsAt <= s.now) continue;
    out.push({
      key: `fever-${f.kind}-${f.endsAt}`,
      label: t("ui.chip.fever", {
        label: t(`fever.${f.kind}.chip`),
        time: clock(f.endsAt - s.now),
      }),
      tone: "fever",
    });
  }
  for (const sp of s.fever.specials) {
    if (sp.endsAt <= s.now) continue;
    out.push({
      key: `fever-special-${sp.stage}`,
      label: t("ui.chip.fever", { label: specialChipText(sp), time: clock(sp.endsAt - s.now) }),
      tone: "fever",
    });
  }
  return out;
}

/** 買った効果を、対象ごとに倍率をまとめて1枚ずつ（子猫の強化＝ミルクに比例する分は別の1枚）。 */
function purchasedChips(s: GameState, c: Content): Chip[] {
  const byTarget = new Map<string, { target: EffectTarget; mul: number }>();
  let kitten: number | null = null;
  for (const e of purchasedEffects(s, c)) {
    // 猫ボーナスの強化は、猫のチップに含めて出す
    if (e.target.kind === "catBonus") continue;
    if (e.perMilk !== undefined) {
      kitten = (kitten ?? 1) * e.mul;
      continue;
    }
    const k = targetKey(e.target);
    const cur = byTarget.get(k);
    if (cur) cur.mul *= e.mul;
    else byTarget.set(k, { target: e.target, mul: e.mul });
  }
  const out: Chip[] = [];
  for (const [k, { target, mul: m }] of byTarget) {
    if (Math.abs(m - 1) < 1e-9) continue;
    out.push({
      key: k,
      label: mulLabel(targetName(target, c), m),
      tone: target.kind === "powerUse" ? "teal" : "amber",
    });
  }
  if (kitten !== null) {
    out.push({
      key: "kitten",
      label: t("ui.chip.kitten", { pct: Math.round((kitten - 1) * 100) }),
      tone: "amber",
    });
  }
  return out;
}

/** 多すぎるときは、うしろのほうを「+N」の1枚にまとめる（中身は title に出す）。 */
function foldChips(all: Chip[]): Chip[] {
  if (all.length <= MAX_CHIPS) return all;
  // 実績のチップは押すと一覧が開くので、まとめずに最後に残す
  const ach = all.find((x) => x.key === "ach");
  const others = all.filter((x) => x !== ach);
  const keep = MAX_CHIPS - 1 - (ach ? 1 : 0);
  const shown = others.slice(0, keep);
  const rest = others.slice(keep);
  shown.push({
    key: "more",
    label: t("ui.chip.more", { n: rest.length }),
    tone: "amber",
    title: rest.map((x) => x.label).join("\n"),
  });
  if (ach) shown.push(ach);
  return shown;
}

/**
 * 左上に並べるチップ。いまだけのもの（フィーバー・季節・ワーム・猫・電力不足）が先、ずっと効くものが後ろ
 * （多すぎるときは後ろからまとめるので）。
 */
export function chips(s: GameState, c: Content, powerEfficiency: number): Chip[] {
  const out = feverChips(s);
  // 季節（C13）と地底のワーム（C6）
  out.push(...extraChips(s, c));
  if (isCatHappy(s)) {
    // 猫ボーナスの強化（catBonus）はここに含めて出す
    const bonus = BALANCE.catBonusPct * mult(collectEffects(s, c), { kind: "catBonus" });
    out.push({
      key: "cat",
      label: t("ui.chip.cat", { pct: Math.round(bonus * 100) }),
      tone: "amber",
    });
  }
  if (powerEfficiency < 1) {
    out.push({
      key: "powerShort",
      label: t("ui.chip.powerShort", { pct: Math.floor(powerEfficiency * 100) }),
      tone: "warn",
    });
  }
  const oc = overclockedLayers(s, c);
  if (oc > 0) {
    out.push({ key: "overclock", label: t("ui.chip.overclock", { n: oc }), tone: "teal" });
  }
  out.push(...purchasedChips(s, c));
  if (s.blueprints.total > 0) {
    out.push({
      key: "bp",
      label: t("ui.chip.blueprints", { pct: s.blueprints.total }),
      tone: "amber",
    });
  }
  if (s.achievements.length > 0) {
    out.push({
      key: "ach",
      label: t("ui.chip.achievements", { pct: achievementPct(s.achievements.length) }),
      tone: "amber",
    });
  }
  return foldChips(out);
}
