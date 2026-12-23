// 層ごとの設定（I3 オーバークロック・I4 モジュールの枠。Ruling AR）。純粋（状態を書き換える操作も含む）。
import { BALANCE } from "../content/balance";
import type { Content, MachineDef } from "../content/types";
import type { GameState, LayerSetting, ModuleKind } from "./types";

export const MODULE_KINDS: readonly ModuleKind[] = ["speed", "prod", "eff"];
/** 層ごとの枠の数の上限。 */
export const MAX_SLOTS = BALANCE.layerSlotCost.length;

/** 設定していない層の設定。 */
export const NO_SETTING: Readonly<LayerSetting> = Object.freeze({
  overclock: false,
  slots: 0,
  modules: Object.freeze([]) as unknown as ModuleKind[],
});

/** 層の設定の倍率。out：電動の機械の生産、plainOut：電動でない機械の生産、power：電動の機械の電力、value：品物の値段。 */
export interface LayerMuls {
  out: number;
  plainOut: number;
  power: number;
  value: number;
}

/** 層の設定を使える深さまで来たか（BALANCE.layerSettingsDepth）。 */
export function layerSettingsOpen(s: GameState): boolean {
  return s.depth >= BALANCE.layerSettingsDepth;
}

/** 層 layer の設定（無ければ何もしていない設定）。 */
export function settingOf(s: GameState, layer: string): Readonly<LayerSetting> {
  return Object.hasOwn(s.layerSettings, layer) ? s.layerSettings[layer]! : NO_SETTING;
}

/** 設定の倍率（オーバークロックとモジュールを掛け合わせる。同じモジュール2つも掛け合わせる）。 */
export function mulsOf(set: Readonly<LayerSetting>): LayerMuls {
  const m: LayerMuls = { out: 1, plainOut: 1, power: 1, value: 1 };
  if (set.overclock) {
    m.out *= BALANCE.overclockOut;
    m.power *= BALANCE.overclockPower;
  }
  for (const k of set.modules) {
    const d = BALANCE.modules[k];
    m.out *= d.out;
    m.plainOut *= d.plainOut;
    m.power *= d.power;
    m.value *= d.value;
  }
  return m;
}

const neutral = (m: LayerMuls) => m.out === 1 && m.plainOut === 1 && m.power === 1 && m.value === 1;

/**
 * いま効いている設定のある層（着いた、内容にある層だけ。まだ着いていない層や、細工したセーブの
 * 層ではない id の設定は効かない）。深さが足りないあいだは無い。層の並びは内容の順。
 */
function effectiveSettings(s: GameState, c: Content): [string, Readonly<LayerSetting>][] {
  const out: [string, Readonly<LayerSetting>][] = [];
  if (!layerSettingsOpen(s)) return out;
  for (const l of c.layers) {
    if (l.startDepth <= s.depth && Object.hasOwn(s.layerSettings, l.id)) {
      out.push([l.id, s.layerSettings[l.id]!]);
    }
  }
  return out;
}

/** いま効いている層の倍率（何も変えない層は入れない）。effectiveSettings の層だけ。 */
export function activeLayerMuls(s: GameState, c: Content): Map<string, LayerMuls> {
  const out = new Map<string, LayerMuls>();
  for (const [layer, set] of effectiveSettings(s, c)) {
    const m = mulsOf(set);
    if (!neutral(m)) out.set(layer, m);
  }
  return out;
}

/** 層 layer にいま効いている倍率（効いていなければすべて 1）。機械の説明のカード用。 */
export function layerMulsAt(s: GameState, c: Content, layer: string): LayerMuls {
  return activeLayerMuls(s, c).get(layer) ?? mulsOf(NO_SETTING);
}

/** 層の倍率 m のうち、種類 d の機械の生産に掛かる分（電動の機械とそうでない機械で違う）。 */
export function outMulOf(d: MachineDef, m: LayerMuls): number {
  return d.powerUse > 0 ? m.out : m.plainOut;
}

/** 層の設定が効く機械か：層に置く機械で、発電機ではない（地上・最前線の機械には効かない）。 */
export function affectedBySettings(d: MachineDef): boolean {
  return d.placement === "layer" && d.stage !== "power";
}

/** レートの記憶の鍵に入れる、設定の中身（効くものだけ。枠の数はレートに効かないので入れない）。 */
export function layerSettingsKey(s: GameState, c: Content): string {
  let key = "";
  for (const [layer, set] of effectiveSettings(s, c)) {
    if (set.overclock || set.modules.length > 0) {
      key += `${layer}:${set.overclock ? 1 : 0}:${set.modules.join("+")},`;
    }
  }
  return key;
}

/** オーバークロックしている層の数（効いているものだけ）。 */
export function overclockedLayers(s: GameState, c: Content): number {
  let n = 0;
  for (const [, set] of effectiveSettings(s, c)) if (set.overclock) n++;
  return n;
}

/** 層 layer で設定を変えられるか（深さが足りて、着いた層）。 */
export function canConfigure(s: GameState, c: Content, layer: string): boolean {
  return layerSettingsOpen(s) && c.layers.some((l) => l.id === layer && l.startDepth <= s.depth);
}

/** 層 layer の枠 index（0 から）を買う値段。 */
export function slotCost(c: Content, layer: string, index: number): number {
  const base = BALANCE.layerSlotCost[index];
  if (base === undefined) return Infinity;
  return base * (c.layers.find((l) => l.id === layer)?.costMul ?? 1);
}

/** 次の枠の値段（もう上限なら null）。 */
export function nextSlotCost(s: GameState, c: Content, layer: string): number | null {
  const n = settingOf(s, layer).slots;
  return n >= MAX_SLOTS ? null : slotCost(c, layer, n);
}

/** 設定を差し替える（新しいオブジェクトにする。ほかの層の設定はそのまま）。 */
function put(s: GameState, layer: string, set: LayerSetting): void {
  s.layerSettings = { ...s.layerSettings, [layer]: set };
}

/** 層 layer のオーバークロックを入れる・切る（無料）。変わったら true。 */
export function setOverclock(s: GameState, c: Content, layer: string, on: boolean): boolean {
  if (!canConfigure(s, c, layer)) return false;
  const cur = settingOf(s, layer);
  if (cur.overclock === on) return false;
  put(s, layer, { ...cur, modules: [...cur.modules], overclock: on });
  return true;
}

/** 層 layer の枠を1つ買う。買えたら true。 */
export function buySlot(s: GameState, c: Content, layer: string): boolean {
  if (!canConfigure(s, c, layer)) return false;
  const cost = nextSlotCost(s, c, layer);
  if (cost === null || !(s.money >= cost)) return false;
  const cur = settingOf(s, layer);
  s.money -= cost;
  put(s, layer, { ...cur, modules: [...cur.modules], slots: cur.slots + 1 });
  return true;
}

/**
 * 設定 cur の枠 index にモジュール kind をはめた（null なら外した）設定。買っていない枠・変わらないときは null。
 * 空いた枠にはめると、詰めて並べる（modules の後ろに足す）。外すと後ろの枠が詰まる。
 */
export function withModule(
  cur: Readonly<LayerSetting>,
  index: number,
  kind: ModuleKind | null,
): LayerSetting | null {
  if (!Number.isInteger(index) || index < 0 || index >= cur.slots) return null;
  if (kind !== null && !MODULE_KINDS.includes(kind)) return null;
  const modules = [...cur.modules];
  if (index < modules.length) {
    if (modules[index] === kind) return null;
    if (kind === null) modules.splice(index, 1);
    else modules[index] = kind;
  } else {
    if (kind === null) return null;
    modules.push(kind);
  }
  return { ...cur, modules };
}

/** 層 layer の枠 index にモジュール kind をはめる（null なら外す。無料）。買っていない枠にははめられない。変わったら true。 */
export function setModule(
  s: GameState,
  c: Content,
  layer: string,
  index: number,
  kind: ModuleKind | null,
): boolean {
  if (!canConfigure(s, c, layer)) return false;
  const next = withModule(settingOf(s, layer), index, kind);
  if (!next) return false;
  put(s, layer, next);
  return true;
}
