// eb07498（機械のティアの前の版）の src/save/compact.ts をそのまま写したもの（b3a3dd6 から変わっていない）。
// その版のページが、ティアの入った短い形のセーブをどう読むかを確かめるテスト専用。手を入れないこと。
// 変えたのは import の道のりだけ（__fixtures__ に置いたため）。
import type { MachineInstance } from "../../core/types";

/**
 * 種類×置き場ごとの1行：[type, layer, id の差, slot の差, 台数, id の差, slot の差, 台数, ...]。
 * 行の中では id の順。差は同じ行の前の機械から（最初の機械は id −1・slot 0 から）。
 * 同じ差が続く機械は「台数」にまとめる（まとめ買いは [1, 1, N] の1組になる）。行は最初に現れた順。
 */
export type MachineGroup = [string, string, ...number[]];

/** 一覧を展開するときの台数の上限（壊れた・細工したセーブで固まらないように）。 */
const MAX_MACHINES = 10_000_000;

/**
 * 機械の一覧をまとめる。id が真に増える順に並んでいるとき（ゲームはそう並べる）だけまとめ、
 * そうでなければ同じ並びに戻せないので null（呼び出し側はそのまま書く）。
 */
export function packMachines(list: readonly MachineInstance[]): MachineGroup[] | null {
  for (let i = 1; i < list.length; i++) if (!(list[i]!.id > list[i - 1]!.id)) return null;
  const rows = new Map<string, { row: MachineGroup; id: number; slot: number }>();
  for (const m of list) {
    const key = `${m.type}\u0000${m.layer}`;
    let g = rows.get(key);
    if (!g) {
      g = { row: [m.type, m.layer], id: -1, slot: 0 };
      rows.set(key, g);
    }
    const dId = m.id - g.id;
    const dSlot = m.slot - g.slot;
    const r = g.row;
    const n = r.length;
    if (n > 2 && r[n - 3] === dId && r[n - 2] === dSlot) (r[n - 1] as number)++;
    else r.push(dId, dSlot, 1);
    g.id = m.id;
    g.slot = m.slot;
  }
  return [...rows.values()].map((g) => g.row);
}

const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);

/**
 * packMachines の逆。id の順に並べて返す。形がおかしい・id が重なる・台数が多すぎるときは null。
 */
export function unpackMachines(raw: unknown): MachineInstance[] | null {
  if (!Array.isArray(raw)) return null;
  const out: MachineInstance[] = [];
  for (const row of raw) {
    if (!Array.isArray(row) || row.length < 2 || (row.length - 2) % 3 !== 0) return null;
    const [type, layer] = row;
    if (typeof type !== "string" || typeof layer !== "string") return null;
    let id = -1;
    let slot = 0;
    for (let i = 2; i < row.length; i += 3) {
      const [dId, dSlot, n] = [row[i], row[i + 1], row[i + 2]];
      if (!isInt(dId) || !isInt(dSlot) || !isInt(n) || dId < 1 || n < 1) return null;
      if (out.length + n > MAX_MACHINES) return null;
      for (let k = 0; k < n; k++) {
        id += dId;
        slot += dSlot;
        if (slot < 0 || !Number.isSafeInteger(id)) return null;
        out.push({ id, type, layer, slot });
      }
    }
  }
  out.sort((a, b) => a.id - b.id);
  for (let i = 1; i < out.length; i++) if (out[i]!.id === out[i - 1]!.id) return null;
  return out;
}
