import { BALANCE } from "../content/balance";

/** v → v+1 の変換。 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const migrations: Record<number, (raw: any) => any> = {
  // 版2：猫が何かを見つけてくる予定（cat.nextFindAt）を足す。セーブの時計から最短の間隔で。
  1: (raw) => ({
    ...raw,
    version: 2,
    cat: { ...raw.cat, nextFindAt: raw.now + BALANCE.catFindIntervalMs[0] },
  }),
};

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
