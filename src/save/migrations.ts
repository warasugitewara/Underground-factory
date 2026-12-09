/** v → v+1 の変換。初版は空。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const migrations: Record<number, (raw: any) => any> = {};

/** fromVersion から順に現行版まで変換する。変換関数が無い版はそのまま通す。 */
export function migrate(raw: unknown, fromVersion: number, toVersion?: number): unknown {
  let cur = raw;
  const target =
    toVersion ?? Math.max(fromVersion, ...Object.keys(migrations).map((k) => Number(k) + 1));
  for (let v = fromVersion; v < target; v++) {
    const fn = migrations[v];
    if (fn) cur = fn(cur);
  }
  return cur;
}
