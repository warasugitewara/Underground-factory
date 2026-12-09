export type Rng = () => number;
export type FeverKind = "frenzy" | "drillRush" | "lucky";
export interface MachineInstance {
  id: number;
  type: string;
  layer: string;
  slot: number;
} // layer: 層id または 'surface' | 'frontier'
export interface ActiveFever {
  kind: FeverKind;
  endsAt: number;
}
export interface FeverSpot {
  layer: string;
  u: number;
  v: number;
  expiresAt: number;
} // u,v は層内の0..1座標
export interface GameState {
  version: number;
  now: number;
  savedAt: number;
  money: number;
  earnedThisRun: number;
  earnedAllTime: number;
  depth: number;
  oreMinedAllTime: number;
  machines: MachineInstance[];
  nextMachineId: number;
  upgrades: string[];
  machineLevels: Record<string, number>;
  cat: {
    mood: number;
    points: number;
    pointProgress: number;
    lastFedAt: number;
    upgrades: string[];
    /** 次に猫が何かを見つけてくる時刻（機嫌が良いときだけ見つける）。 */
    nextFindAt: number;
  };
  blueprints: { total: number; unspent: number; upgrades: string[] };
  achievements: string[];
  fever: { nextSpawnAt: number; spot: FeverSpot | null; active: ActiveFever[] };
  stats: { clicks: number; relocations: number; feversClaimed: number; playMs: number };
  /**
   * どのバランスで始めた（または、お知らせを読んだ）セーブか。BALANCE_REV より小さければ、
   * 大きな調整の前のセーブなので一度だけお知らせを出す。
   */
  balanceRev: number;
  /** はじめての遊び方の案内（「次にやること」）。core/guide.ts。 */
  guide: GuideState;
}
/**
 * 案内の進み具合。step は今の段（GUIDE_STEPS の添字。GUIDE_END は締めの一行、GUIDE_FINISHED は終わり）。
 * hidden は×で隠した。closeAt は締めの一行を消す時刻。
 */
export interface GuideState {
  step: number;
  hidden: boolean;
  closeAt: number;
}
/**
 * 鉱脈を出す場所の目安：いま画面に見えていて、もう掘った範囲。
 * u は横（ワールドの幅に対する 0..1）、v は層ごとの縦（層の中の 0..1）。
 */
export interface FeverViewHint {
  u0: number;
  u1: number;
  layers: Array<{ layer: string; v0: number; v1: number }>;
  /** 出してはいけない箱（最前線の岩とその上の部屋など）。層の中の割合。 */
  avoid?: Array<{ layer: string; u0: number; u1: number; v0: number; v1: number }>;
}
/**
 * セーブの版。新しい欄（cat.nextFindAt など）は decode が既定値で埋めるので、版は上げない
 * （キャッシュに残った古いページが、新しいセーブを「新しすぎる」と捨てないように）。
 */
export const SAVE_VERSION = 1;
/** バランスの版。1 = 日単位の進み方への大きな調整（層ごとの値段など）。印の無い古いセーブは 0。 */
export const BALANCE_REV = 1;
