/**
 * v → v+1 の変換。いまは空。欄を足すだけなら版を上げずに serialize の withDefaults で埋める
 * （古いページが新しいセーブを読めるように）。形を変えるときだけここに足す。
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const migrations: Record<number, (raw: any) => any> = {};

/** fromVersion から順に現行版まで変換する。変換関数が無い版はそのまま通す。 */
export function migrate(
  raw: unknown,
  fromVersion: number,
  toVersion?: number,
  table: Record<number, (raw: any) => any> = migrations, // eslint-disable-line @typescript-eslint/no-explicit-any
): unknown {
  let cur = raw;
  const target =
    toVersion ?? Math.max(fromVersion, ...Object.keys(table).map((k) => Number(k) + 1));
  for (let v = fromVersion; v < target; v++) {
    const fn = table[v];
    if (fn) cur = fn(cur);
  }
  return cur;
}
