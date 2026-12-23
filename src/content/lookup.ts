/** id で引ける定義。 */
interface HasId {
  readonly id: string;
}

const indexes = new WeakMap<
  readonly HasId[],
  { length: number; map: ReadonlyMap<string, HasId> }
>();

/**
 * 定義の一覧（CONTENT の machines・layers など）から id で引く。無ければ undefined。
 * 対応表は一覧ごとに一度だけ作る（長さが変わったら作り直す）。同じ id が2つあれば、find と同じく先のもの。
 * 毎フレーム作り直す配列には使わない（表を作るぶん find より遅い）。
 */
export function byId<T extends HasId>(list: readonly T[], id: string): T | undefined {
  let hit = indexes.get(list);
  if (!hit || hit.length !== list.length) {
    const map = new Map<string, HasId>();
    for (const d of list) if (!map.has(d.id)) map.set(d.id, d);
    hit = { length: list.length, map };
    indexes.set(list, hit);
  }
  return hit.map.get(id) as T | undefined;
}
