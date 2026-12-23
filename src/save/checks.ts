// 読み込んだ値の形を確かめる小さな関数。セーブのどの欄（serialize・extras・city・house）でも同じ決まりで見る。
// セーブは手で直されたり壊れたりするので、どの値にもどんな型でも入りうるものとして扱う。

export type Obj = Record<string, unknown>;

/** 欄を持つふつうのオブジェクト（null と配列は違う）。 */
export const isObj = (x: unknown): x is Obj =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/** 有限の数（JSON の 1e400 は Infinity になるので、数とみなさない）。 */
export const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/** 0 以上の整数（番号・個数・レベル）。 */
export const isCount = (x: unknown): x is number => isNum(x) && Number.isInteger(x) && x >= 0;

export const isStr = (x: unknown): x is string => typeof x === "string";
