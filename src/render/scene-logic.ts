// マップ描画の「決め事」だけを集めた純関数（pixi に依存しない。テスト対象）。
import { t } from "../content/strings";
import type { LayerLive, PowerLive, StageLive } from "../core/live";
import { formatJa, formatMul } from "../core/numbers";
import type { LayerLine } from "../core/rates";
import {
  GRID_TOP,
  HEADER_Y,
  LAYER_STAGES,
  ROWS,
  SHAFT_X,
  SLOT,
  SURFACE_SPOTS,
  ZONES,
  type BeltReach,
  type LayerStage,
  type Rect,
} from "./world";

/** ドット絵 1 ドットをワールドで何 px にするか（マップ上はすべてこの 1 種類）。 */
export const PX = 2;

/**
 * 世界の四角の外も、景色を続けて描く幅（世界 px）。右は縮小したときやショップの下、上下は世界より
 * 背の高い画面で見える：空は空、地上は地面、地下はその深さの岩（暗がりもそのまま）が続く。
 * 左は見えない（カメラは世界の左端を画面の左端より右へ出さない）。
 */
export const OUTSIDE_X = 8192;
export const OUTSIDE_Y = 2048;

/** 縦穴の幅と左端。 */
export const SHAFT_W = 64;
export const SHAFT_LEFT = SHAFT_X - SHAFT_W / 2;

/** 星を散らすための乱数（0 以上 1 未満）。同じ seed なら、いつも同じ並び。 */
export function fixedRandom(seed: number): () => number {
  let s = seed;
  return () => (s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296;
}

// ---- 層の中の配置（world.ts の機械グリッドから求める） ----
/** 工程ごとのグリッド範囲の x。 */
export function zoneX(stage: LayerStage): { x0: number; x1: number } {
  const z = ZONES[stage];
  return { x0: z.x0, x1: z.x1 };
}

export interface LayerGeometry {
  /** 機械が並ぶ掘り抜かれた広間 */
  hall: Rect;
  /** 縦穴から広間までの横穴 */
  tunnel: Rect;
  /** 鉱石が採掘→精錬へ流れるベルト（右向き） */
  laneIn: { y: number; x0: number; x1: number };
  /** 製品が精錬→縦穴へ戻るベルト（左向き） */
  laneOut: { y: number; x0: number; x1: number };
  /** ベルトがどこまで伸びるか（none ならベルトを描かない）。 */
  reach: BeltReach;
  /** 精錬が無い層：行きのベルトの端から帰りのベルトへ下りる折り返し（x は中心）。 */
  turn: { x: number; y0: number; y1: number } | null;
  /** 警告マークを置く y（行きのベルトの、詰まった工程の手前に溜まる鉱石の山の上） */
  warnY: number;
}

/**
 * 層の広間とベルトの位置。reach（world の beltReach）が transport なら、行きのベルトは運搬の区画の
 * 端で終わって帰りのベルトへ下りる（空いた精錬の区画の上には何も描かない）。
 */
export function layerGeometry(top: number, reach: BeltReach = "smelt"): LayerGeometry {
  const mine = zoneX("mine");
  const smelt = zoneX("smelt");
  const transport = zoneX("transport");
  const power = zoneX("power");
  // グリッドの下に「×N」の行、その下に行きと帰りのベルト
  const laneInY = top + GRID_TOP + ROWS * SLOT + 44;
  const laneOutY = laneInY + 36;
  const hallY = top + 16;
  const hallBottom = laneOutY + 28;
  const hallX = mine.x0 - 16;
  const tunnelY = laneInY - 28;
  const short = reach !== "smelt";
  return {
    hall: { x: hallX, y: hallY, w: power.x1 + 16 - hallX, h: hallBottom - hallY },
    tunnel: { x: SHAFT_X + 32, y: tunnelY, w: hallX - (SHAFT_X + 32), h: hallBottom - tunnelY },
    laneIn: { y: laneInY, x0: mine.x0, x1: short ? transport.x1 : (smelt.x0 + smelt.x1) / 2 },
    laneOut: { y: laneOutY, x0: SHAFT_X + 16, x1: short ? transport.x1 : smelt.x1 },
    reach,
    turn: short ? { x: transport.x1, y0: laneInY, y1: laneOutY } : null,
    warnY: laneInY - 44,
  };
}

/** 地上ベルト：縦穴の脇から固定の出荷所まで。 */
export const SURFACE_BELT = { x0: SHAFT_X + 32, x1: SURFACE_SPOTS.depot.x + 24 };

/** 流れの順の工程（この間に矢印を描く）。 */
const FLOW_STAGES: readonly LayerStage[] = ["mine", "transport", "smelt"];

/** 層の広間の見出し（工程名）、工程の間の矢印、縦穴の脇の「出荷へ」の位置（どれも中心）。 */
export function lineMarks(top: number): {
  headers: Array<{ stage: LayerStage; x: number; y: number }>;
  arrows: Array<{ x: number; y: number }>;
  toShip: { x: number; y: number };
} {
  const y = top + HEADER_Y;
  const headers = LAYER_STAGES.map((stage) => {
    const z = ZONES[stage];
    return { stage, x: (z.x0 + z.x1) / 2, y };
  });
  const arrows = FLOW_STAGES.slice(1).map((st, i) => ({
    x: (ZONES[FLOW_STAGES[i]!].x1 + ZONES[st].x0) / 2,
    y,
  }));
  const g = layerGeometry(top);
  const toShip = { x: (SHAFT_X + 32 + g.hall.x) / 2, y: (g.tunnel.y + g.laneOut.y - 16) / 2 };
  return { headers, arrows, toShip };
}

// ---- 流れるもの ----
/** 1 本のベルトに載せる数：流量（個/秒）に比例、上限あり。 */
export const ITEMS_PER_FLOW = 2;
export const MAX_ITEMS = 14;
export function itemCount(flow: number): number {
  if (!(flow > 0)) return 0;
  return Math.min(MAX_ITEMS, Math.ceil(flow * ITEMS_PER_FLOW));
}

/** ベルトの速さ（ワールド px/秒）の下限・上限と、流量 1 個/秒のときの速さ。 */
export const BELT_MIN = 18;
export const BELT_MAX = 96;
const BELT_AT_ONE = 30;
/** 電力不足で遅くなっても、動いているのが分かる速さ。 */
const BELT_CRAWL = 6;
/**
 * ベルトの速さ（ワールド px/秒）：流量（個/秒）の桁で速くなり（1 個/秒で 30、10 倍ごとに +12）、
 * [BELT_MIN, BELT_MAX] に収める。流れが無ければ止まる（0）。電力の効率 efficiency の分だけ遅い
 * （電力不足が目に見えるように。下限 BELT_CRAWL）。
 */
export function beltSpeed(flow: number, efficiency = 1): number {
  if (!(flow > 0)) return 0;
  const v = Math.min(BELT_MAX, Math.max(BELT_MIN, BELT_AT_ONE + 12 * Math.log10(flow)));
  const e = Math.min(1, Math.max(0, efficiency));
  return Math.max(BELT_CRAWL, v * e);
}

/**
 * ベルトの進んだ距離（ワールド px）。層ごとの流れの速さ（beltSpeed）で毎フレーム進め、ベルトの
 * 模様と載っている品物が同じだけ動く。速さはレートが変わったときだけ決め直す。
 */
export class BeltClock {
  private dist = new Map<string, number>();
  private speed = new Map<string, number>();
  private surfaceSpeed = 0;
  /** 地上のベルト（全層の合計の流れ）の進んだ距離。 */
  surface = 0;

  /** レートが変わったとき：層ごとの流れと電力の効率から速さを決める。 */
  setRates(lines: readonly LayerLine[], efficiency: number): void {
    let total = 0;
    for (const l of lines) {
      const flow = l.ore + l.ingot;
      total += flow;
      this.speed.set(l.layer, beltSpeed(flow, efficiency));
    }
    this.surfaceSpeed = beltSpeed(total, efficiency);
    // 無くなった層（はじめから・移転で、もう着いていない層）の速さと距離は捨てる
    if (this.speed.size > lines.length) {
      const now = new Set(lines.map((l) => l.layer));
      for (const id of this.speed.keys()) {
        if (!now.has(id)) {
          this.speed.delete(id);
          this.dist.delete(id);
        }
      }
    }
  }

  /** 速さを持っている層（テスト用）。 */
  layers(): string[] {
    return [...this.speed.keys()];
  }

  advance(dt: number): void {
    for (const [id, v] of this.speed)
      if (v > 0) this.dist.set(id, (this.dist.get(id) ?? 0) + v * dt);
    this.surface += this.surfaceSpeed * dt;
  }

  distOf(layer: string): number {
    return this.dist.get(layer) ?? 0;
  }
}

/** count 個を x0→x1 に等間隔で並べ、phase（0..1）だけ進めた位置。x1 < x0 なら左向き。 */
export function lanePositions(count: number, phase: number, x0: number, x1: number): number[] {
  const out: number[] = [];
  if (count <= 0) return out;
  const p = ((phase % 1) + 1) % 1;
  for (let i = 0; i < count; i++) {
    const f = (i / count + p) % 1;
    out.push(x0 + (x1 - x0) * f);
  }
  return out;
}

export type JamStage = "mine" | "transport" | "smelt" | "ship";
/**
 * 詰まりの見せ方。warn: 警告マークを出す工程。pileBefore: 手前に鉱石が溜まる工程。
 * 採掘が律速なのは普通の状態（詰まりではない）なので、警告も溜まりも出さない。
 * 精錬炉が 1 台も無い層（インゴットが 0）は鉱石のまま売る仕様なので、精錬の手前にも溜めない。
 */
export function congestion(line: LayerLine): { warn: JamStage | null; pileBefore: JamStage[] } {
  const pileBefore: JamStage[] = [];
  const b = line.bottleneck;
  if (b === "transport" || b === "ship") pileBefore.push(b);
  if (line.smeltShort && line.ingot > 0) pileBefore.push("smelt");
  return { warn: b === "mine" ? null : b, pileBefore };
}

// ---- いまの数字（工程の見出しの下・層の名前の横） ----
/** 工程の見出しの下の「12/秒 ×1.5」。 */
export function stageLiveText(st: StageLive): string {
  return t("map.stage.live", { rate: formatJa(st.rate), mul: formatMul(st.mul) });
}
/** 電力の見出しの下の「使う量/作る量」と、足りないときの「効率 45%」（HUD の電力不足のチップと同じ。足りていれば null）。 */
export function powerLiveText(p: PowerLive): { text: string; short: string | null } {
  return {
    text: t("map.power.live", { use: formatJa(p.use), gen: formatJa(p.gen) }),
    short: p.efficiency < 1 ? t("map.power.short", { pct: Math.floor(p.efficiency * 100) }) : null,
  };
}
/** 層の名前の横の「+1.2万/秒（45%）」（稼いでいる層が 1 つなら割合を出さない）。 */
export function layerEarnText(l: LayerLive): string {
  const money = formatJa(l.money);
  if (l.share === null) return t("map.layer.earn.only", { money });
  const pct = Math.round(l.share * 100);
  // 稼いでいるのに 0% と出ないように
  return t("map.layer.earn", { money, pct: pct === 0 && l.share > 0 ? "<1" : pct });
}

// ---- 見えている部分とカリング ----
/**
 * ラベル（中心 center・大きさ size）を、層 layer の見えている部分（visible との重なり）の中に、
 * 端から margin 離して置く。見えている部分のほうが小さければ、その真ん中。層が見えていなければそのまま。
 */
export function placeInView(
  center: { x: number; y: number },
  size: { w: number; h: number },
  layer: Rect,
  visible: Rect,
  margin: number,
): { x: number; y: number } {
  const x0 = Math.max(layer.x, visible.x);
  const x1 = Math.min(layer.x + layer.w, visible.x + visible.w);
  const y0 = Math.max(layer.y, visible.y);
  const y1 = Math.min(layer.y + layer.h, visible.y + visible.h);
  if (x1 <= x0 || y1 <= y0) return center;
  const axis = (c: number, a0: number, a1: number, len: number) => {
    const lo = a0 + len / 2 + margin;
    const hi = a1 - len / 2 - margin;
    return lo <= hi ? Math.min(hi, Math.max(lo, c)) : (a0 + a1) / 2;
  };
  return { x: axis(center.x, x0, x1, size.w), y: axis(center.y, y0, y1, size.h) };
}
export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
export function contains(r: Rect, p: { x: number; y: number }): boolean {
  return p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h;
}

// ---- 猫 ----
export type CatPose = "walk" | "sleep" | "eat";
export interface CatBrain {
  pose: CatPose;
  lastMood: number;
  eatUntil: number;
}
export const CAT_SLEEP_BELOW = 10;
export const CAT_EAT_MS = 2500;
/** 機嫌が「はっきり上がった」とみなす差（時間で下がる分は負なので混ざらない）。 */
const MOOD_JUMP = 5;

export function newCatBrain(mood: number): CatBrain {
  return { pose: mood < CAT_SLEEP_BELOW ? "sleep" : "walk", lastMood: mood, eatUntil: 0 };
}

/** 機嫌が跳ね上がったら少し食べる。機嫌 10 未満は寝る。それ以外は歩く。now はミリ秒。 */
export function stepCat(b: CatBrain, mood: number, now: number): CatBrain {
  let eatUntil = b.eatUntil;
  if (mood - b.lastMood >= MOOD_JUMP) eatUntil = now + CAT_EAT_MS;
  const pose: CatPose = now < eatUntil ? "eat" : mood < CAT_SLEEP_BELOW ? "sleep" : "walk";
  return { pose, lastMood: mood, eatUntil };
}

// ---- 猫をなでる（地図の猫を押したとき。飾りだけで数字は変わらない） ----
/** なでられた反応の長さ（秒）：座って目を細め、しっぽを振る。歩くのはそのあいだ止まる。 */
export const CAT_PET_S = 1.4;
/** 反応の始めに 2 回はねる長さ（秒）と高さ（ワールド px）。 */
const CAT_HOP_S = 0.5;
const CAT_HOP_PX = 6;
/** ハートが浮かんで消えるまで（秒）と、上がる高さ（ワールド px）。 */
export const CAT_HEART_S = 1.1;
const CAT_HEART_RISE = 26;

/**
 * しつこくなですぎると威嚇する（試遊レビュー。飾りだけで数字は変わらない）：CAT_ANNOY_S 秒のうちに
 * CAT_ANNOY_PETS 回なでると、背中を丸めて毛を逆立て「シャーッ！」。威嚇のあいだ（CAT_HISS_S 秒）は
 * なでても反応しない。威嚇が済むと数え直し。
 */
export const CAT_ANNOY_PETS = 6;
export const CAT_ANNOY_S = 5;
export const CAT_HISS_S = 1.8;
/** 威嚇の始めに体がぶるぶる震える長さ（秒）。 */
const CAT_SHAKE_S = 0.6;

/** なでた時刻（秒、古い順）に now を足す。CAT_ANNOY_S 秒のうちに CAT_ANNOY_PETS 回に届いたら威嚇（数え直し）。 */
export function catPetCount(
  recent: readonly number[],
  now: number,
): { recent: number[]; hiss: boolean } {
  const kept = recent.filter((t) => now - t < CAT_ANNOY_S && t <= now);
  kept.push(now);
  if (kept.length >= CAT_ANNOY_PETS) return { recent: [], hiss: true };
  return { recent: kept, hiss: false };
}

/** 威嚇してから since 秒の、横の震え（ワールド px）。動きを減らす設定では震えない。 */
export function catHissShake(since: number, still = false): number {
  if (still || !(since >= 0) || since >= CAT_SHAKE_S) return 0;
  return Math.floor(since / 0.05) % 2 === 0 ? 1 : -1;
}

/** 威嚇の怒りマーク（💢）：威嚇のあいだ頭の上で小さく脈打つ。動きを減らす設定では動かない。 */
export function catAngryAt(since: number, still = false): { dy: number; scale: number } | null {
  if (!(since >= 0) || since >= CAT_HISS_S) return null;
  if (still) return { dy: 0, scale: 1 };
  const beat = Math.floor(since / 0.25) % 2 === 0;
  return { dy: beat ? 0 : -1, scale: beat ? 1 : 1.2 };
}

/** なでてから since 秒の猫の浮き（上が負）。動きを減らす設定（still）では浮かない。 */
export function catPetHop(since: number, still = false): number {
  if (still || !(since >= 0) || since >= CAT_HOP_S) return 0;
  return -Math.round(Math.abs(Math.sin((since / CAT_HOP_S) * 2 * Math.PI)) * CAT_HOP_PX);
}

/** なでてから since 秒のハートの位置（猫の頭の上からの差）と濃さ。消えたら null。 */
export function catHeartAt(
  since: number,
  still = false,
): { dx: number; dy: number; alpha: number } | null {
  if (!(since >= 0) || since >= CAT_HEART_S) return null;
  const u = since / CAT_HEART_S;
  // 動きを減らす設定では上がらず、その場で薄くなる
  const dy = still ? 0 : -Math.round(u * CAT_HEART_RISE);
  const dx = still ? 0 : Math.round(Math.sin(u * 2 * Math.PI) * 3);
  return { dx, dy, alpha: u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4 };
}

// ---- はじめての一掘りの案内 ----
const HINT_PULSE_S = 1.2;
/** まだ一度も掘っていなければ案内の文言キー（タッチ操作なら「タップ」）。掘ったら null。 */
export function digHint(clicks: number, coarsePointer: boolean): string | null {
  if (clicks > 0) return null;
  return coarsePointer ? "map.digHint.tap" : "map.digHint.click";
}
/** 案内のゆっくりした明滅（0.6〜1。薄いときも読める濃さ）。 */
export function digHintAlpha(time: number): number {
  return 0.8 + 0.2 * Math.cos((time / HINT_PULSE_S) * 2 * Math.PI);
}

/** つるはしの振り（秒）：何もしないときに一度振る間隔と、振り下ろしの長さ。 */
export const PICK_IDLE_S = 2.4;
const PICK_SWING_S = 0.3;
/** 押してから、当たったこまを見せる長さ。 */
const PICK_STRIKE_S = 0.18;

/**
 * 掘削面のつるはしのこま（0：振り上げ、1：振り下ろす途中、2：岩に当たった）。押した直後
 * （strikeAt から PICK_STRIKE_S 秒）は振り下ろして当てる。それ以外は PICK_IDLE_S 秒ごとに一度振り、
 * 「ここを掘る」と分かるようにする。動きを減らす設定（still）では、押したときだけ振る。
 */
export function pickFrame(time: number, strikeAt: number, still = false): 0 | 1 | 2 {
  const since = time - strikeAt;
  if (since >= 0 && since < PICK_STRIKE_S) return since < PICK_STRIKE_S / 3 ? 1 : 2;
  if (still) return 0;
  const k = (time % PICK_IDLE_S) - (PICK_IDLE_S - PICK_SWING_S);
  if (k < 0) return 0;
  if (k < PICK_SWING_S * 0.3) return 1;
  if (k < PICK_SWING_S * 0.8) return 2;
  return 1;
}

/**
 * ベルトのコマ（4 コマ。1 コマで模様が 2 ドット＝4px 進む）を、進んだ距離 dist から選ぶ。
 * やぐらの巻き上げ車輪も同じ距離で回す（1 コマ 22.5°、ふちが 4〜5px 進む）。
 */
const BELT_STEP = 2 * PX;
export function beltFrame(dist: number, frames: number): number {
  return ((Math.floor(dist / BELT_STEP) % frames) + frames) % frames;
}
