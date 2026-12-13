const UNITS: readonly (readonly [string, number])[] = [
  ["万", 1e4],
  ["億", 1e8],
  ["兆", 1e12],
  ["京", 1e16],
  ["垓", 1e20],
  ["秭", 1e24],
  ["穣", 1e28],
  ["溝", 1e32],
  ["澗", 1e36],
  ["正", 1e40],
  ["載", 1e44],
  ["極", 1e48],
  ["恒河沙", 1e52],
  ["阿僧祇", 1e56],
  ["那由他", 1e60],
  ["不可思議", 1e64],
  ["無量大数", 1e68],
];

const EXPONENT_FROM = 1e72;
// Tiny ABSOLUTE tolerance on the already-scaled value, so exact decimal inputs
// survive binary float error (1.15 * 100 = 114.999...) without ever pushing a
// value like 99.99999999 across a display step.
const EPS = 1e-9;

/** 3 significant digits, always floored (never overstate what the player can afford). */
function fixed3(v: number): string {
  const d = v < 10 ? 2 : v < 100 ? 1 : 0;
  const p = 10 ** d;
  return (Math.floor(v * p + EPS) / p).toFixed(d);
}

/** 整数で数えるもの（個数・価格・ポイント）。100未満でも小数を出さない。 */
export function formatCount(n: number): string {
  return n < 100 ? String(Math.max(0, Math.floor(n))) : formatJa(n);
}

export function formatJa(n: number): string {
  if (Number.isNaN(n) || n <= 0) return "0";
  if (n === Infinity) return formatJa(EXPONENT_FROM);
  if (n < 1e4) {
    if (n >= 100) return Math.floor(n).toLocaleString("ja-JP");
    return fixed3(n);
  }
  if (n >= EXPONENT_FROM) {
    // toExponential(20) yields the double's digits beyond its precision, so it
    // never rounds up; truncating the string (no float math) keeps it a floor.
    const [mant = "0", exp = "0"] = n.toExponential(20).split("e");
    return `${mant.slice(0, 4)}e${Number(exp)}`;
  }
  let name = "万";
  let size = 1e4;
  for (const [uName, uSize] of UNITS) {
    if (n >= uSize) {
      name = uName;
      size = uSize;
    }
  }
  return fixed3(n / size) + name;
}

/**
 * 深さ（m）を cm まで：「123.45」「1,234.56」。切り捨て（まだ掘っていない深さは出さない）。
 * 小数は常に 2 桁なので、掘っているあいだ数字の幅が変わらない。100万m 以上は formatJa に任せる。
 */
export function formatDepth(m: number): string {
  if (!(m > 0)) return "0.00";
  if (m >= 1e6) return formatJa(m);
  const cm = Math.floor(m * 100 + 1e-6);
  return (cm / 100).toLocaleString("ja-JP", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatDuration(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return m > 0 ? `${h}時間${m}分` : `${h}時間`;
  if (m > 0) return s > 0 ? `${m}分${s}秒` : `${m}分`;
  return `${s}秒`;
}

/** 倍率（×の後ろ）：小数1桁（1 は 1.0）。1000 以上は formatJa。 */
export function formatMul(m: number): string {
  if (!Number.isFinite(m) || m <= 0) return "0.0";
  return m < 1000 ? m.toFixed(1) : formatJa(m);
}
