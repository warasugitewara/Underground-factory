import type { Content } from "../content";
import * as actions from "./actions";
import type { ClickResult } from "./actions";
import { feedCat } from "./cat";
import { pourCity, type PourResult } from "./city";
import * as house from "./house";
import * as craft from "./craft";
import { catPetFever, claimFever, newCatPetMemo } from "./fever";
import { hideGuide, settleGuide, showGuide, updateGuide } from "./guide";
import * as layerSettings from "./layer-settings";
import { applyOffline, type OfflineReport } from "./offline";
import { relocate } from "./prestige";
import { ratesFor, type Rates } from "./rates";
import type { MergeTier } from "./tier";
import { tick } from "./tick";
import type { FeverClaim, FeverSpot, FeverViewHint, GameState, ModuleKind, Rng } from "./types";
import * as worm from "./worm";

/**
 * イベントと、受け取る値。
 * 'change' は状態が変わるたび（advance 1回につき最大1回）。'click' は click() の戻り値そのもの。
 * 'catFind' は猫が見つけてきたお金の額、'catPoints' は増えた猫ポイントの数（オフラインの分は 'offline' の報告に入る）。
 * 'wormSpawn' は地底のワームが新しく出たとき（C6）。'seasonOre' は季節の鉱石を見つけたとき（C13、鉱石の id）。
 */
export interface GameEvents {
  change: undefined;
  /** 開いた層の id。 */
  layerUnlocked: string;
  /** 達成した実績の id。 */
  achievement: string;
  feverSpawn: FeverSpot | null;
  offline: OfflineReport;
  click: ClickResult;
  catFind: number;
  catPoints: number;
  wormSpawn: undefined;
  seasonOre: string;
  /** 完成した工場都市の段階（0 から）。 */
  cityStage: number;
  /** 工場都市をはじめて全部完成させた（クリア）。そのときの全体のプレイ時間。 */
  cityClear: number;
}
export type GameEvent = keyof GameEvents;
type Listener = (payload?: unknown) => void;

const STEP_MS = 100;
const OFFLINE_GAP_MS = 5_000;

/** 小さな決定的乱数（mulberry32）。 */
export function seededRng(seed: number): Rng {
  let a = Math.floor(Math.abs(seed)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Game {
  readonly content: Content;
  state: GameState;
  private readonly rng: Rng;
  private readonly listeners = new Map<string, Set<Listener>>();
  private lastRealNow: number | null = null;
  private pendingMs = 0;
  private offlineReport: OfflineReport | null = null;
  private viewHint: (() => FeverViewHint | null) | undefined;
  private readonly catPet = newCatPetMemo();

  constructor(o: { content: Content; state: GameState; rng?: Rng }) {
    this.content = o.content;
    this.state = o.state;
    this.rng = o.rng ?? seededRng(o.state.now);
    // 読み込んだセーブの済んだ段は、お知らせを出さずに済ませる
    settleGuide(this.state, this.content);
  }

  /**
   * いまの状態のレート。ティックで計算したものを使い回し、レートの元（機械・効果・層など）が
   * 変わるまで同じオブジェクトを返す（ratesFor）。
   */
  rates(): Rates {
    return ratesFor(this.state, this.content);
  }

  /**
   * 実時間 realNow まで進める。前回からの dt（初回は state.savedAt から）。
   * dt < 0 は 0。dt > 5秒は applyOffline、それ以外は 100ms 固定ステップのティック（端数は持ち越す）。
   */
  advance(realNow: number): void {
    const prev = this.lastRealNow ?? this.state.savedAt;
    this.lastRealNow = realNow;
    const raw = realNow - prev;
    const dt = Number.isFinite(raw) && raw > 0 ? raw : 0;
    const s = this.state;

    if (dt > OFFLINE_GAP_MS) {
      this.pendingMs = 0;
      const report = applyOffline(s, this.content, dt);
      this.offlineReport = report;
      updateGuide(s, this.content);
      for (const id of report.newLayers) this.emit("layerUnlocked", id);
      this.emit("offline", report);
      this.emit("change");
      return;
    }

    this.pendingMs += dt;
    let ticks = 0;
    while (this.pendingMs >= STEP_MS) {
      this.pendingMs -= STEP_MS;
      ticks++;
      const ev = tick(s, this.content, STEP_MS, this.rng, this.viewHint);
      for (const id of ev.newLayers) this.emit("layerUnlocked", id);
      for (const id of ev.newAchievements) this.emit("achievement", id);
      if (ev.fever === "spawned") this.emit("feverSpawn", s.fever.spot);
      if (ev.catFind > 0) this.emit("catFind", ev.catFind);
      if (ev.catPoints > 0) this.emit("catPoints", ev.catPoints);
      if (ev.worm) this.emit("wormSpawn");
    }
    if (ticks > 0) {
      updateGuide(s, this.content);
      // セーブ本体は savedAt を書き換えないので、ここで「最後に進めた時刻」を持たせる。
      // 次回起動時の初回 advance はここからの経過をオフラインとして扱う。
      s.savedAt = s.now;
      this.emit("change");
    }
  }

  click(): ClickResult {
    const r = actions.click(this.state, this.content);
    updateGuide(this.state, this.content);
    for (const id of r.newLayers) this.emit("layerUnlocked", id);
    this.emit("click", r);
    this.emit("change");
    return r;
  }

  buyMachine(type: string, layer: string): boolean {
    return this.mutate(actions.buyMachine(this.state, this.content, type, layer));
  }

  /** n 台まとめて買う（払えるときだけ全部）。買った台数を返す。 */
  buyMachines(type: string, layer: string, n: number): number {
    const bought = actions.buyMachines(this.state, this.content, type, layer, n);
    this.mutate(bought > 0);
    return bought;
  }

  /** 置き場 layer の type を tier に n 組まとめる（まとめられて払えるときだけ全部）。まとめた組の数を返す。 */
  mergeMachines(type: string, layer: string, tier: MergeTier, n: number): number {
    const merged = actions.mergeMachines(this.state, this.content, type, layer, tier, n);
    this.mutate(merged > 0);
    return merged;
  }

  /** 層 layer のオーバークロックを入れる・切る（無料）。 */
  setOverclock(layer: string, on: boolean): boolean {
    return this.mutate(layerSettings.setOverclock(this.state, this.content, layer, on));
  }

  /** 層 layer のモジュールの枠を1つ買う。 */
  buySlot(layer: string): boolean {
    return this.mutate(layerSettings.buySlot(this.state, this.content, layer));
  }

  /** 層 layer の枠 index にモジュールをはめる（null で外す。無料）。 */
  setModule(layer: string, index: number, kind: ModuleKind | null): boolean {
    return this.mutate(layerSettings.setModule(this.state, this.content, layer, index, kind));
  }

  buyUpgrade(id: string): boolean {
    return this.mutate(actions.buyUpgrade(this.state, this.content, id));
  }

  levelMachine(type: string): boolean {
    return this.mutate(actions.levelMachine(this.state, type));
  }

  buyCatUpgrade(id: string): boolean {
    return this.mutate(actions.buyCatUpgrade(this.state, this.content, id));
  }

  buyBlueprintUpgrade(id: string): boolean {
    return this.mutate(actions.buyBlueprintUpgrade(this.state, this.content, id));
  }

  feedCat(): boolean {
    const before = this.state.cat.points;
    const fed = this.mutate(feedCat(this.state, this.content));
    const gained = this.state.cat.points - before;
    if (gained > 0) this.emit("catPoints", gained);
    return fed;
  }

  /** はじめての案内を×で隠す／「ガイドを表示」で出し直す。 */
  setGuideHidden(hidden: boolean): void {
    if (hidden) hideGuide(this.state);
    else showGuide(this.state);
    this.mutate(true);
  }

  /**
   * 鉱脈を出す場所の目安（いま見えていて、掘った範囲）を返す関数を渡す。鉱脈が出るときだけ呼ばれる。
   */
  setViewHint(view: (() => FeverViewHint | null) | undefined): void {
    this.viewHint = view;
  }

  /** 鉱脈をつかまえる。引いたもの（工程スペシャルなら工程・台数・倍率、コンボの数）を返す。 */
  claimFever(): FeverClaim | null {
    const claim = claimFever(this.state, this.content, this.rng);
    if (claim) {
      if (claim.seasonOre) this.emit("seasonOre", claim.seasonOre);
      this.emit("change");
    }
    return claim;
  }

  /**
   * 猫をなでた（威嚇されていないとき）。ごく低い確率で短い鉱脈フィーバーが起き、起きたら true。
   * 連打で狙えないよう、くじは数秒に1回まで・当たったあとはしばらく引かない（catPetFever）。
   */
  petCat(): boolean {
    const hit = catPetFever(this.state, this.rng, this.catPet);
    if (hit) this.emit("change");
    return hit;
  }

  /** 地底のワームの巣穴を開ける（C6）。 */
  openWormNest(): boolean {
    return this.mutate(worm.openNest(this.state));
  }

  /** ワームを呼ぶ・止める。 */
  setWormCalling(on: boolean): boolean {
    return this.mutate(worm.setWormCalling(this.state, on));
  }

  /** ワーム id を倒す。返ったお金と金色だったかを返す。 */
  popWorm(id: number): { money: number; golden: boolean } | null {
    const r = worm.popWorm(this.state, id);
    this.mutate(r !== null);
    return r;
  }

  /** いるワームを全部倒す。返ったお金の合計を返す。 */
  popAllWorms(): number {
    const had = this.state.worms.list.length > 0;
    const money = worm.popAllWorms(this.state);
    this.mutate(had);
    return money;
  }

  /** 工房を建てる・1つ上げる（I6）。 */
  buyWorkshop(): boolean {
    return this.mutate(craft.buyWorkshop(this.state, this.content));
  }

  /** 部品 part を作る・止める。 */
  setCraft(part: string, on: boolean): boolean {
    return this.mutate(craft.setCraft(this.state, this.content, part, on));
  }

  /** 部品の強化を買う。 */
  buyPartUpgrade(id: string): boolean {
    return this.mutate(craft.buyPartUpgrade(this.state, this.content, id));
  }

  /** 工場都市のいまの段階に、お金を amount だけ注ぎ込む（Ruling AW）。 */
  pourCity(amount: number): PourResult | null {
    const r = pourCity(this.state, this.content, amount);
    if (r) {
      if (r.completed !== null) this.emit("cityStage", r.completed);
      if (r.cleared) this.emit("cityClear", this.state.stats.playMs);
    }
    this.mutate(r !== null);
    return r;
  }

  /** 家具 id を買う（空いた枠があれば、そのまま置く）。 */
  /** 家に入った（案内の印を消す）。 */
  visitHouse(): boolean {
    return this.mutate(house.visitHouse(this.state));
  }

  buyFurniture(id: string): boolean {
    return this.mutate(house.buyFurniture(this.state, this.content, id));
  }

  /** 持っている家具 id を空いた枠に置く。 */
  placeFurniture(id: string): boolean {
    return this.mutate(house.placeFurniture(this.state, this.content, id));
  }

  /** 置いている家具 id をしまう（持ったまま）。 */
  storeFurniture(id: string): boolean {
    return this.mutate(house.storeFurniture(this.state, id));
  }

  /** 猫の毛色（coat）か首輪（collar）を変える（見た目だけ）。 */
  setCatLook(kind: "coat" | "collar", id: string): boolean {
    return this.mutate(house.setCatLook(this.state, this.content, kind, id));
  }

  /** 移転して得た設計図の枚数を返す（0 なら何もしない）。 */
  relocate(): number {
    const n = relocate(this.state);
    this.mutate(n > 0);
    return n;
  }

  /**
   * 最後のオフライン反映の報告を受け取る（受け取ったら消える）。
   * 'offline' の購読より前に advance しても、HUD があとから「おかえり」を出せるように残しておく。
   */
  takeOfflineReport(): OfflineReport | null {
    const r = this.offlineReport;
    this.offlineReport = null;
    return r;
  }

  /**
   * 読み込んだセーブに差し替える（検証済みのものを渡すこと）。
   * 読み込みでは留守の時間を稼がせない：セーブ内の時刻をすべて「いま」へずらす
   * （クールダウン・フィーバーの残り時間は保ったまま）。
   */
  replaceState(s: GameState): void {
    const delta = (this.lastRealNow ?? this.state.now) - s.now;
    if (Number.isFinite(delta) && delta !== 0) {
      s.now += delta;
      if (s.cat.lastFedAt > 0) s.cat.lastFedAt += delta;
      s.fever.nextSpawnAt += delta;
      s.cat.nextFindAt += delta;
      if (s.fever.spot) s.fever.spot.expiresAt += delta;
      for (const f of s.fever.active) f.endsAt += delta;
      for (const f of s.fever.specials) f.endsAt += delta;
      s.worms.nextSpawnAt += delta;
      for (const w of s.worms.list) w.since += delta;
    }
    s.savedAt = s.now;
    settleGuide(s, this.content);
    this.offlineReport = null;
    this.state = s;
    this.pendingMs = 0;
    this.emit("change");
  }

  on<K extends GameEvent>(ev: K, cb: (payload: GameEvents[K]) => void): () => void;
  /** 知らない名前でもつなげる（何も来ない）。 */
  on(ev: string & {}, cb: Listener): () => void;
  on(ev: string, cb: Listener): () => void {
    let set = this.listeners.get(ev);
    if (!set) {
      set = new Set();
      this.listeners.set(ev, set);
    }
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }

  private emit<K extends GameEvent>(
    ev: K,
    ...payload: GameEvents[K] extends undefined ? [] : [GameEvents[K]]
  ): void {
    const set = this.listeners.get(ev);
    if (!set) return;
    for (const cb of set) cb(payload[0]);
  }

  private mutate(changed: boolean): boolean {
    if (changed) {
      updateGuide(this.state, this.content);
      this.emit("change");
    }
    return changed;
  }
}
