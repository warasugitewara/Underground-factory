/** 定義の名前と説明の文のキー（strings.ts の <種類>.<id>.name と <種類>.<id>.desc）。 */
export const textKeys = (kind: string, id: string): { nameKey: string; descKey: string } => ({
  nameKey: `${kind}.${id}.name`,
  descKey: `${kind}.${id}.desc`,
});
