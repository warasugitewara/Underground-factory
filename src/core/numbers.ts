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
// Guards floor() against binary float error (e.g. 1.15 * 100 = 114.999...).
const EPS = 1e-9;

/** 3 significant digits, always floored (never overstate what the player can afford). */
function fixed3(v: number): string {
  const d = v < 10 ? 2 : v < 100 ? 1 : 0;
  const p = 10 ** d;
  return (Math.floor(v * p * (1 + EPS)) / p).toFixed(d);
}

export function formatJa(n: number): string {
  if (Number.isNaN(n) || n <= 0) return "0";
  if (n === Infinity) return formatJa(EXPONENT_FROM);
  if (n < 1e4) {
    if (n >= 100) return Math.floor(n).toLocaleString("ja-JP");
    return fixed3(n);
  }
  if (n >= EXPONENT_FROM) {
    const [mant, exp] = n.toExponential(12).split("e");
    const m = Math.floor(Number(mant) * 100 * (1 + EPS)) / 100;
    return `${m.toFixed(2)}e${Number(exp)}`;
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

export function formatDuration(ms: number): string {
  const total = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return m > 0 ? `${h}時間${m}分` : `${h}時間`;
  if (m > 0) return s > 0 ? `${m}分${s}秒` : `${m}分`;
  return `${s}秒`;
}
