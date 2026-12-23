// 地上の飾り（scene-surface.ts）と、空を渡る太陽・月（scene-sky.ts）の動きの計算だけ。pixi を使わないので
// テストできる。
import type { Arc } from "../core/daytime";
import { GROUND_Y, WORLD_W } from "./world";

/** 太陽と月の通り道：地平線の高さ（中心）と、真上に来たときにどれだけ上がるか。 */
const ARC_HORIZON = GROUND_Y - 20;
const ARC_RISE = GROUND_Y - 70;
/** 空を渡るものの位置（世界の左の外から右の外まで）。 */
export function arcPoint(a: Arc): { x: number; y: number } {
  return {
    x: Math.round(-16 + a.p * (WORLD_W + 32)),
    y: Math.round(ARC_HORIZON - a.alt * ARC_RISE),
  };
}

/** 工房（I6）のレベル → 地上に描く建物の段階（0 = まだ無い）。 */
export function workshopStage(level: number): 0 | 1 | 2 | 3 {
  if (level <= 0) return 0;
  if (level <= 3) return 1;
  if (level <= 6) return 2;
  return 3;
}

/** 工場都市の完成した段階の数 → 地上に描く建物の数（0..5。おかしい値は 0、多すぎれば 5）。 */
export function cityBuildings(built: number): number {
  if (!(built > 0)) return 0;
  return Math.min(5, Math.floor(built));
}

/** 工房の絵（24x32）の煙突の先（絵の中の位置）。段階 1..3。 */
export const WORKSHOP_CHIMNEY: Readonly<Record<1 | 2 | 3, { x: number; y: number }>> = {
  1: { x: 16.5, y: 7 },
  2: { x: 18.5, y: 2 },
  3: { x: 19.5, y: 1 },
};

/** 作業員の往復の道。x0 で荷を受け取り、x1 へ運んで置き、手ぶらで戻る。 */
export interface WorkerRoute {
  x0: number;
  x1: number;
  /** 歩く速さ（px/秒）。 */
  speed: number;
  /** 両端で立ち止まる秒数。 */
  pause: number;
  /** 時間のずれ（秒）。 */
  phase: number;
}

export interface WorkerPose {
  x: number;
  /** 右を向いているか。 */
  right: boolean;
  /** 袋を背負っているか（x0 → x1 の間）。 */
  carry: boolean;
  /** 歩きの足の形（0 / 1）。止まっているときは 0。 */
  step: 0 | 1;
}

/** 歩いた距離 STEP_PX ごとに足を入れ替える。 */
const STEP_PX = 6;

/** time 秒の作業員の位置と形。 */
export function workerAt(r: WorkerRoute, time: number): WorkerPose {
  const len = Math.max(1, r.x1 - r.x0);
  const walk = len / r.speed;
  const period = 2 * (walk + r.pause);
  const t = (((time + r.phase) % period) + period) % period;
  const step = (d: number): 0 | 1 => (Math.floor(d / STEP_PX) % 2 === 0 ? 0 : 1);
  if (t < walk) {
    const d = r.speed * t;
    return { x: r.x0 + d, right: true, carry: true, step: step(d) };
  }
  if (t < walk + r.pause) return { x: r.x1, right: false, carry: false, step: 0 };
  if (t < 2 * walk + r.pause) {
    const d = r.speed * (t - walk - r.pause);
    return { x: r.x1 - d, right: false, carry: false, step: step(d) };
  }
  return { x: r.x0, right: true, carry: false, step: 0 };
}

export interface Puff {
  /** 煙突の先からのずれ（px、2 倍した世界の大きさ）。 */
  dx: number;
  dy: number;
  /** 絵の倍率（PX をかける前）。 */
  scale: number;
  alpha: number;
}

/** 煙の一つのかたまりが出てからの割合 u（0..1）での形。右へ流れながら上がって広がり、薄れる。 */
export function puffAt(u: number, seed: number): Puff {
  const k = Math.min(1, Math.max(0, u));
  const wobble = Math.sin(k * 6 + seed * 2.3) * 2;
  return {
    dx: k * 18 + wobble,
    dy: -k * 34,
    scale: 0.5 + k * 0.9,
    alpha: Math.min(1, k * 8) * (1 - k) * 0.6,
  };
}
