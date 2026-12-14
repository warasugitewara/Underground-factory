import type { Stage } from "../content/types";

export type Rng = () => number;
/** fever.active に入る種類。古いページが読めるのはこの3つだけ（工程スペシャルは fever.specials）。 */
export type FeverKind = "frenzy" | "drillRush" | "lucky";
export interface MachineInstance {
  id: number;
  type: string;
  layer: string;
  slot: number;
  /**
   * 機械のティア（I2）。無い = 1（ふつうの機械）、2 = 改良型（10台分）、3 = 上位型（100台分）。
   * あとで足した欄なので省ける（古いセーブ・古いページはこの欄を知らないまま、そのまま通す）。
   */
  tier?: 2 | 3;
} // layer: 層id または 'surface' | 'frontier'
export interface ActiveFever {
  kind: FeverKind;
  endsAt: number;
}
/**
 * 効果中の工程スペシャル。mul は引いたときの台数で決めた全体の生産の倍率（あとで買い足しても変わらない）。
 * fever.active とは別の欄に持つ（古いページの読み込みが知らない種類で失敗しないように）。
 */
export interface ActiveSpecial {
  stage: Stage;
  mul: number;
  endsAt: number;
}
/** 鉱脈から引いたもの。工程スペシャルは工程・引いたときの台数・倍率つき。 */
export type FeverOutcome =
  | { kind: FeverKind }
  | { kind: "special"; stage: Stage; count: number; mul: number };
/** 鉱脈をつかまえた結果（演出と文言に使う）。combo は効いている時間つきフィーバーの種類の数。 */
export type FeverClaim = FeverOutcome & {
  combo: number;
  /** この1回で見つかった季節の鉱石（C13。見つからなければ無い）。 */
  seasonOre?: string;
  /** この1回でコンボ（2つ以上）になった・増えた。 */
  comboUp: boolean;
};
export interface FeverSpot {
  layer: string;
  u: number;
  v: number;
  expiresAt: number;
} // u,v は層内の0..1座標
/**
 * 遊んだ記録。awayMs から下は Ruling BC であとで足した欄（古いセーブには無い。読み込みで 0 にする）。
 * 時間は ms、awayEarned はお金。
 */
export interface GameStats {
  clicks: number;
  relocations: number;
  feversClaimed: number;
  /** 遊んでいた時間の合計（tick の分）。 */
  playMs: number;
  /** 閉じていた（放置していた）時間の合計（applyOffline の elapsedMs。上限で切る前の実時間）。 */
  awayMs: number;
  /** いちばん長かった1回の放置。 */
  awayLongestMs: number;
  /** 放置しているあいだに稼いだお金の合計。 */
  awayEarned: number;
  /** この移転（移転してから、または、はじめてから）の playMs。移転で 0 に戻る。 */
  runPlayMs: number;
  /** この移転の awayMs。移転で 0 に戻る。 */
  runAwayMs: number;
}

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
  fever: {
    nextSpawnAt: number;
    spot: FeverSpot | null;
    active: ActiveFever[];
    /** 効果中の工程スペシャル（古いセーブには無い。読み込みで [] にする）。 */
    specials: ActiveSpecial[];
  };
  stats: GameStats;
  /**
   * どのバランスで始めた（または、お知らせを読んだ）セーブか。BALANCE_REV より小さければ、
   * 大きな調整の前のセーブなので一度だけお知らせを出す。
   */
  balanceRev: number;
  /** はじめての遊び方の案内（「次にやること」）。core/guide.ts。 */
  guide: GuideState;
  /**
   * 層ごとの設定（I3 オーバークロック・I4 モジュールの枠）。層 id → 設定。設定していない層は無い。
   * あとで足した欄（古いセーブには無い。読み込みで {} にする）。移転で消える。core/layer-settings.ts。
   */
  layerSettings: Record<string, LayerSetting>;
  /**
   * 地底のワーム（C6）。あとで足した欄（古いセーブには無い。読み込みで既定値にする）。
   * 移転で巣穴とワームは消える（ワームは移転の前に倒して受け取る）。倒した数は残る。core/worm.ts。
   */
  worms: WormState;
  /** 季節の鉱石（C13）。あとで足した欄。見つけた鉱石は移転しても残る。core/season.ts。 */
  seasons: SeasonState;
  /** 部品と自動クラフト（I6）。あとで足した欄。移転で消える。core/craft.ts。 */
  craft: CraftState;
  /**
   * 工場都市（Ruling AW）。あとで足した欄（古いセーブには無い。読み込みで既定値にする）。
   * 移転しても残る（どの版の移転も、この欄には触らない：Ruling AW のセーブの決め事）。core/city.ts。
   */
  city: CityState;
  /**
   * 家の中（家具と猫の見た目）。あとで足した欄（古いセーブには無い。読み込みで既定値にする）。
   * 移転しても残る（工場都市と同じく、どの版の移転もこの欄には触らない）。core/house.ts。
   */
  house: HouseState;
}
/** 家の中。 */
export interface HouseState {
  /** 持っている家具の id（買った順）。 */
  owned: string[];
  /** 枠に置いている家具の id（壁・床それぞれ、並んだ順に左の枠から）。どれも owned にある。 */
  placed: string[];
  /** 猫の毛色（content/house.ts の CAT_COATS の id）。 */
  coat: string;
  /** 猫の首輪（CAT_COLLARS の id）。 */
  collar: string;
  /**
   * 家に入れることの案内をどこまで見たか（地図の猫小屋の目印と「家に入る」の印を消すため）。
   * 0：まだ入っていない、1：入った（家具はまだ買えない周回）、2：家具を買えるようになってから入った。
   */
  seen: number;
}
/** 工場都市の進み具合。 */
export interface CityState {
  /** 完成した段階の数（0..段階の数）。 */
  built: number;
  /** いま建てている段階に注ぎ込んだお金（完成すると 0 に戻る）。 */
  poured: number;
  /** はじめて全部の段階を完成させたときの、全体のプレイ時間（stats.playMs）。まだなら null。 */
  clearedAtPlayMs: number | null;
  /** 完成までのプレイ時間のいちばん短い記録（まだなら null）。 */
  bestClearMs: number | null;
}
/**
 * 地底のワーム。layer・u・v は付いている場所（鉱脈と同じ、層の中の 0..1）。eaten はお腹にためたお金、
 * since は付いた時刻（長く付いているほど倒したときに多く返る）。
 */
export interface Worm {
  id: number;
  layer: string;
  u: number;
  v: number;
  eaten: number;
  since: number;
  golden: boolean;
}
export interface WormState {
  /** 巣穴を開けた（ワームを呼べる）。 */
  nest: boolean;
  /** 呼んでいる（止めると新しく出なくなる。いまいるワームは残る）。 */
  calling: boolean;
  list: Worm[];
  nextSpawnAt: number;
  nextId: number;
  /** 倒した数（移転しても残る。実績に使う）。 */
  popped: number;
  /** 倒した金色のワームの数（移転しても残る）。 */
  goldenPopped: number;
}
export interface SeasonState {
  /** 見つけた季節の鉱石の id。 */
  found: string[];
  /** 季節のあいだにつかまえた鉱脈の数（oreEvery 回ごとに鉱石が1つ見つかる）。 */
  progress: number;
}
export interface CraftState {
  /** 工房のレベル（0 = まだ建てていない）。 */
  level: number;
  /** 作っている部品の id。 */
  make: string[];
  /** 持っている部品（部品の id → 個数。端数もある）。 */
  stock: Record<string, number>;
  /** 買った部品の強化の id。 */
  upgrades: string[];
}
/** モジュールの種類：速度・生産性・効率。 */
export type ModuleKind = "speed" | "prod" | "eff";
/** 層の設定。modules.length ≤ slots ≤ 2（modules は詰めて並べる：枠 i にはまっているのは modules[i]）。 */
export interface LayerSetting {
  overclock: boolean;
  /** 買った枠の数。 */
  slots: number;
  modules: ModuleKind[];
}
/**
 * 案内の進み具合。step は今の段の id（GUIDE_STEPS の id。"closing" は締めの一行、"done" は終わり）。
 * hidden は×で隠した。closeAt は締めの一行を消す時刻。
 */
export interface GuideState {
  step: string;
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
