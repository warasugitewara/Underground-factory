import { t } from "../content";
import type { BuyAmount } from "../core/actions";
import type { Game } from "../core/game";
import { formatCount } from "../core/numbers";
import type { OfflineReport } from "../core/offline";
import { newGame } from "../core/state";
import { BALANCE_REV, type GameState } from "../core/types";
import { logFirstErrorPerStage } from "../loop";
import type { MachineHover, MapView } from "../render/map-view";
import type { SaveStatus } from "../save/autosave";
import { slotIsAhead } from "../save/storage";
import { downloadSaveFile, importText, toShareText } from "../save/transfer";
import { achievementPct } from "./achievement-list";
import { loadBuyAmount, saveBuyAmount } from "./buy-amount";
import { buildView, type CameraInfo, type HudView, type ShopTab } from "./hud-view";
import { focusOf, keyAction } from "./keys";
import {
  loadLayerSettingsOpen,
  loadMapNumbers,
  saveLayerSettingsOpen,
  saveMapNumbers,
} from "./map-numbers";
import { loadRateUnit, saveRateUnit, setRateUnit, type RateUnit } from "./rate-unit";

// 表示データ（hud-view.ts）とチップ（chips.ts）はここからも読めるようにしておく
export * from "./chips";
export * from "./hud-view";

/** これより短い留守は「おかえり」を出さない（タブの切り替え程度）。 */
const WELCOME_MIN_MS = 60_000;
const TOAST_MS = 4_000;
/** 一度に出すお知らせの数（古いものから消す）。 */
export const MAX_TOASTS = 3;
/** まとめた実績のお知らせに名前を出す数。 */
const TOAST_NAMES = 2;
const REFRESH_MS = 100;
const MOBILE_QUERY = "(max-width: 767px)";
/** キーの + / − で拡大・縮小する倍率（地図の「＋／−」ボタンと同じ）。 */
const KEY_ZOOM_STEP = 1.25;
/**
 * PC で画面の右がショップと拡大縮小の列に隠れる幅（px）：右の余白 16 + ショップ 300 + 16 +
 * 列 44 + 8。スマホではショップは下のシートで、列は小さいので 0。
 */
export const MAP_INSET_RIGHT = 384;

export interface Toast {
  id: number;
  text: string;
  /** 2 行目（まとめた実績の名前など）。 */
  detail?: string;
  until: number;
  /** 実績のお知らせは、出ているあいだに来た分を 1 つにまとめる。 */
  kind?: "achievement";
  names?: string[];
}
export type ImportOutcome = { ok: true } | { ok: false; message: string };
/** 前の住所から持って来たセーブと、このブラウザのセーブを並べるときの一方。 */
export interface SaveSummary {
  /** これまでに稼いだお金（earnedAllTime。移転しても減らない）。 */
  earned: number;
  /** 保存した時刻。 */
  savedAt: number;
}
/** 前の住所から届いたセーブ（どちらで遊ぶかの確認を出しているあいだだけ）。 */
export interface IncomingSave {
  text: string;
  incoming: SaveSummary;
  local: SaveSummary;
}
/** HUD が使う保存の操作。 */
export interface HudSaver {
  saveNow(): void;
  /** 別のタブに譲った（いま譲った）ときは何もせず false。 */
  snapshotNow(): boolean;
  /** 「はじめから」の前に、いまの工場を間引かれない場所に書く。 */
  keepBeforeReset(): "ok" | "keptEarlier" | "otherTab" | "failed";
  /** 「はじめから」の直前の工場（無ければ null）。 */
  beforeReset(): { state: GameState; savedAt: number } | null;
}

export interface HudModel {
  readonly game: Game;
  readonly map: MapView;
  /** 10Hz で作り直すスナップショット。 */
  readonly view: HudView;
  readonly saveStatus: SaveStatus | null;
  /** 保存の操作をしてよいか（別のタブで開かれていたら false。書き出しはいつでもできる）。 */
  readonly canSave: boolean;
  readonly welcome: OfflineReport | null;
  /** 工場都市をはじめて完成させたときの「完成！」（そのときのプレイ時間）。閉じれば null。 */
  readonly cityClear: number | null;
  readonly toasts: Toast[];
  readonly camera: CameraInfo | null;
  /** マップでカーソルを合わせた（タップした）機械。説明のカードを出す。 */
  readonly machineHover: MachineHover | null;
  /** 実時間（ms）。「N秒前」の表示に使う。 */
  readonly now: number;
  /** 幅768px未満（スマホ配置）。 */
  readonly mobile: boolean;
  refresh(): void;
  /** 機械を置く層を選ぶ（値段と台数の表示もその層のものになる）。 */
  setPlaceLayer(id: string): void;
  /** 機械のまとめ買いの数を選ぶ（この端末に覚えておく。セーブには入れない）。 */
  setBuyAmount(amount: BuyAmount): void;
  /** 速さの単位（/秒 か /時）を選ぶ（この端末に覚えておく。セーブには入れない）。 */
  setRateUnit(unit: RateUnit): void;
  /** 地図の「数値」を出しているか（この端末に覚えておく。はじめは出す）。 */
  readonly showNumbers: boolean;
  setShowNumbers(show: boolean): void;
  /** 機械タブの「層の設定」を開いているか（この端末に覚えておく。はじめは閉じる）。 */
  readonly layerSettingsOpen: boolean;
  setLayerSettingsOpen(open: boolean): void;
  /** ショップで開いているタブ。 */
  shopTab: ShopTab;
  /** スマホのシートが開いているか（PC では常に開いて見える）。 */
  shopOpen: boolean;
  /** ショップのタブを開く（スマホではシートも開く）。実績のチップから。 */
  openShopTab(tab: ShopTab): void;
  /** 移転する（前にスナップショットを取る）。得た設計図の枚数を返す。 */
  relocate(): number;
  /** ゲームを操作して、すぐに表示を更新する。 */
  act<T>(f: (g: Game) => T): T;
  dismissWelcome(): void;
  dismissCityClear(): void;
  /** 家の中の画面を出しているか（地上の猫小屋か、猫の世話の「家に入る」から）。 */
  readonly houseOpen: boolean;
  openHouse(): void;
  closeHouse(): void;
  /** 上中央に数秒だけお知らせを出す。 */
  toast(text: string): void;
  exportText(): string;
  downloadSave(): void;
  importSave(text: string): ImportOutcome;
  /** 前の住所から届いたセーブで、どちらで遊ぶかの確認を出しているとき（それ以外は null）。 */
  readonly incomingSave: IncomingSave | null;
  /**
   * 前の住所から #ugf-import= で届いたセーブを受け取る（起動のときに一度）。ふだんの読み込みと同じ検証を通す。
   * このブラウザにセーブが無ければ（localSavedAt が null）そのまま読む。あれば黙って上書きせず、確認を出す。
   */
  offerHandoff(text: string, localSavedAt: number | null): void;
  /** 届いたセーブで遊ぶ（いまの工場はスナップショットへ）。読み込めたら true。 */
  acceptHandoff(): boolean;
  /** いまのセーブのまま続ける（届いたセーブは捨てる。前の住所のページからまた持って来られる）。 */
  declineHandoff(): void;
  /** 大きなバランス調整より前のセーブを読んだとき、一度だけ出すお知らせ。 */
  readonly balanceNotice: boolean;
  /** お知らせを閉じる（印をつけて保存する。もう出さない）。 */
  dismissBalanceNotice(): void;
  /** 「はじめから」の確認を出しているか。 */
  readonly resetConfirm: boolean;
  /** 「はじめから」をしても、取ってある（いまより進んだ）前の工場をそのまま残すか（確認の文を変える）。 */
  readonly resetKeepsEarlier: boolean;
  /** 「はじめから」の確認を出す（お知らせからでも。お知らせは読んだことにする）。 */
  askReset(): void;
  cancelReset(): void;
  /**
   * はじめからやり直す：いまの工場を「はじめから」の前の工場として残し（間引かれない）、
   * 新しいゲームを始めて保存する。残せなければやり直さない。
   */
  startOver(): boolean;
  /** 「はじめから」の前の工場が残っているか（「やり直す前の工場に戻す」を出す）。 */
  readonly hasBeforeReset: boolean;
  readonly restoreConfirm: boolean;
  askRestore(): void;
  cancelRestore(): void;
  /** 「はじめから」の前の工場に戻す（いまの工場はスナップショットへ。残した工場は消さない）。 */
  restoreBeforeReset(): boolean;
  /** はじめての案内を×で隠す（保存する。「その他」の「ガイドを表示」で戻せる）。 */
  hideGuide(): void;
  showGuide(): void;
  destroy(): void;
}

/** ページ（タブ）が隠れているか。document の無いところ（テスト）では隠れていない。 */
const pageHidden = (): boolean => typeof document !== "undefined" && document.hidden === true;

class Hud implements HudModel {
  view: HudView = $state.raw() as unknown as HudView;
  #shopTab: ShopTab = $state("machines");
  shopOpen: boolean = $state(false);
  saveStatus: SaveStatus | null = $state.raw(null);
  welcome: OfflineReport | null = $state.raw(null);
  cityClear: number | null = $state(null);
  houseOpen: boolean = $state(false);
  toasts: Toast[] = $state.raw([]);
  camera: CameraInfo | null = $state.raw(null);
  machineHover: MachineHover | null = $state.raw(null);
  now: number = $state(0);
  mobile: boolean = $state(false);
  showNumbers: boolean = $state(loadMapNumbers());
  layerSettingsOpen: boolean = $state(loadLayerSettingsOpen());
  readonly canSave: boolean = $derived(this.saveStatus?.kind !== "otherTab");
  balanceNotice: boolean = $state(false);
  resetConfirm: boolean = $state(false);
  resetKeepsEarlier: boolean = $state(false);
  hasBeforeReset: boolean = $state(false);
  restoreConfirm: boolean = $state(false);
  incomingSave: IncomingSave | null = $state.raw(null);

  private readonly offs: (() => void)[] = [];
  private readonly timer: ReturnType<typeof setInterval>;
  private nextToast = 1;
  private placeLayer: string | null = null;
  private buyAmount: BuyAmount = loadBuyAmount();

  constructor(
    readonly game: Game,
    readonly map: MapView,
    private readonly saver: HudSaver,
    private readonly getSaveStatus: () => SaveStatus | null,
  ) {
    // 速さの単位は表示の関数が読むので、最初の表示より先に、この端末に覚えておいた単位にしておく
    setRateUnit(loadRateUnit());
    this.refresh();
    map.setNumbers(this.showNumbers);
    // HUD より先に advance されていても「おかえり」を出す
    this.showWelcome(game.takeOfflineReport());
    this.balanceNotice = game.state.balanceRev < BALANCE_REV;
    this.hasBeforeReset = saver.beforeReset() !== null;
    this.offs.push(
      game.on("offline", () => this.showWelcome(game.takeOfflineReport())),
      game.on("layerUnlocked", (id) => {
        const l = game.content.layers.find((x) => x.id === id);
        if (l) this.toast(t("ui.layerUnlocked", { layer: t(l.nameKey) }));
      }),
      game.on("achievement", (id) => {
        const a = game.content.achievements.find((x) => x.id === id);
        if (a) this.achievementToast(t(a.nameKey));
      }),
      game.on("feverSpawn", () => this.toast(t("ui.fever.spawn"))),
      game.on("catFind", (n) => this.toast(t("ui.cat.found", { n: formatCount(n) }))),
      game.on("catPoints", (n) => this.toast(t("ui.cat.pointGot", { n }))),
      game.on("seasonOre", (id) =>
        this.toast(t("ui.extras.season.found", { name: t(`seasonOre.${id}`) })),
      ),
      // 工場都市（Ruling AW）：段階の完成はお知らせ、全部の完成は一度だけの「完成！」
      game.on("cityStage", (i) =>
        this.toast(t("ui.city.built", { name: t(`city.${i + 1}.name`) })),
      ),
      game.on("cityClear", (playMs) => {
        this.cityClear = playMs;
      }),
      map.onCameraChange((cam, v) => {
        this.camera = { x: cam.x, y: cam.y, zoom: cam.zoom, viewW: v.w, viewH: v.h };
      }),
      map.onMachineHover((h) => {
        this.machineHover = h;
      }),
      map.onOpenHouse(() => this.openHouse()),
    );
    if (typeof globalThis.matchMedia === "function") {
      const mq = globalThis.matchMedia(MOBILE_QUERY);
      const sync = () => {
        this.mobile = mq.matches;
        map.setInsetRight(mq.matches ? 0 : MAP_INSET_RIGHT);
      };
      sync();
      mq.addEventListener("change", sync);
      this.offs.push(() => mq.removeEventListener("change", sync));
    }
    // キーボード：Space で掘る、+ / − で拡大・縮小（ボタンや入力欄・ダイアログのキーは横取りしない）
    if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
      const onKey = (e: KeyboardEvent) => {
        const a = keyAction(e, focusOf(document.activeElement));
        if (!a) return;
        e.preventDefault();
        if (a === "dig") this.act((g) => g.click());
        else map.zoomBy(a === "zoomIn" ? KEY_ZOOM_STEP : 1 / KEY_ZOOM_STEP);
      };
      document.addEventListener("keydown", onKey);
      this.offs.push(() => document.removeEventListener("keydown", onKey));
    }
    // タブが隠れているあいだは作り直さない（戻ったら次の回で追いつく）。作り直しの例外は記録して、
    // 次の回でまた試す（HUD の不具合でゲームのループは止まらない：ループとは別のタイマー）
    const logError = logFirstErrorPerStage();
    this.timer = setInterval(() => {
      if (pageHidden()) return;
      try {
        this.refresh();
      } catch (err) {
        logError("hud", err);
      }
    }, REFRESH_MS);
  }

  /** ショップで開いているタブ。変えたらすぐに作り直す（そのタブの行だけを作るので）。 */
  get shopTab(): ShopTab {
    return this.#shopTab;
  }

  set shopTab(tab: ShopTab) {
    if (tab === this.#shopTab) return;
    this.#shopTab = tab;
    this.refresh();
  }

  refresh(): void {
    this.now = Date.now();
    this.view = buildView(this.game, this.placeLayer, this.buyAmount, this.#shopTab);
    this.saveStatus = this.getSaveStatus();
    if (this.toasts.some((x) => x.until <= this.now)) {
      this.toasts = this.toasts.filter((x) => x.until > this.now);
    }
  }

  setPlaceLayer(id: string): void {
    this.placeLayer = id;
    this.refresh();
  }

  setBuyAmount(amount: BuyAmount): void {
    this.buyAmount = amount;
    saveBuyAmount(amount);
    this.refresh();
  }

  setRateUnit(unit: RateUnit): void {
    setRateUnit(unit);
    saveRateUnit(unit);
    this.refresh();
  }

  setShowNumbers(show: boolean): void {
    this.showNumbers = show;
    saveMapNumbers(show);
    this.map.setNumbers(show);
  }

  setLayerSettingsOpen(open: boolean): void {
    if (open === this.layerSettingsOpen) return;
    this.layerSettingsOpen = open;
    saveLayerSettingsOpen(open);
  }

  openShopTab(tab: ShopTab): void {
    this.shopTab = tab;
    this.shopOpen = true;
  }

  relocate(): number {
    // 移転の前の工場をスナップショットに残す（戻したくなったとき用）
    this.saver.snapshotNow();
    const n = this.act((g) => g.relocate());
    // 移転後の工場を本体に書く（スナップショットのほうが新しいまま残らないように）
    if (n > 0) this.saver.saveNow();
    // はじめての移転で家具が買えるようになる：猫小屋から入れることと一緒に知らせる
    if (n > 0 && this.game.state.stats.relocations === 1) this.toast(t("ui.house.furnitureOpen"));
    return n;
  }

  act<T>(f: (g: Game) => T): T {
    const r = f(this.game);
    this.refresh();
    return r;
  }

  private showWelcome(rep: OfflineReport | null): void {
    if (rep && rep.elapsedMs >= WELCOME_MIN_MS && rep.appliedMs > 0) this.welcome = rep;
  }

  dismissWelcome(): void {
    this.welcome = null;
  }

  dismissCityClear(): void {
    this.cityClear = null;
  }

  openHouse(): void {
    this.machineHover = null;
    this.houseOpen = true;
    // 入ったら、地図の猫小屋の目印と「家に入る」の印を消す
    this.game.visitHouse();
  }

  closeHouse(): void {
    this.houseOpen = false;
  }

  toast(text: string): void {
    const now = Date.now();
    this.push({ id: this.nextToast++, text, until: now + TOAST_MS });
  }

  private push(toast: Toast): void {
    this.toasts = [...this.toasts, toast].slice(-MAX_TOASTS);
  }

  /** 実績のお知らせ。まだ出ているものがあれば「実績を3つ達成！」のように 1 つにまとめる。 */
  private achievementToast(name: string): void {
    const now = Date.now();
    const cur = this.toasts.find((x) => x.kind === "achievement" && x.until > now);
    if (!cur) {
      this.push({
        id: this.nextToast++,
        text: t("ui.achievementGot", { name, pct: achievementPct(1) }),
        until: now + TOAST_MS,
        kind: "achievement",
        names: [name],
      });
      return;
    }
    const names = [...(cur.names ?? []), name];
    const rest = names.length - TOAST_NAMES;
    const merged: Toast = {
      ...cur,
      names,
      text: t("ui.achievementsGot", { n: names.length, pct: achievementPct(names.length) }),
      detail:
        names.slice(0, TOAST_NAMES).join("・") +
        (rest > 0 ? ` ${t("ui.toast.more", { n: rest })}` : ""),
      until: now + TOAST_MS,
    };
    this.toasts = this.toasts.map((x) => (x === cur ? merged : x));
  }

  exportText(): string {
    return toShareText(this.game.state, Date.now());
  }

  downloadSave(): void {
    downloadSaveFile(this.game.state);
  }

  importSave(text: string): ImportOutcome {
    return this.loadSave(text, t("ui.import.done"));
  }

  offerHandoff(text: string, localSavedAt: number | null): void {
    const r = importText(text);
    if (!r.ok) {
      this.toast(t("ui.handoff.error", { reason: t(`ui.import.reason.${r.reason}`) }));
      return;
    }
    if (localSavedAt === null) {
      const out = this.loadSave(text, t("ui.handoff.done"));
      if (!out.ok) this.toast(out.message);
      return;
    }
    this.incomingSave = {
      text,
      incoming: { earned: r.state.earnedAllTime, savedAt: r.savedAt },
      local: { earned: this.game.state.earnedAllTime, savedAt: localSavedAt },
    };
  }

  acceptHandoff(): boolean {
    const inc = this.incomingSave;
    if (!inc) return false;
    this.incomingSave = null;
    const out = this.loadSave(inc.text, t("ui.handoff.done"));
    if (!out.ok) {
      this.toast(out.message);
      return false;
    }
    // 「おかえり」は読み込む前の工場のものなので閉じる
    this.welcome = null;
    return true;
  }

  declineHandoff(): void {
    if (!this.incomingSave) return;
    this.incomingSave = null;
    this.toast(t("ui.handoff.kept"));
  }

  private loadSave(text: string, done: string): ImportOutcome {
    if (!this.canSave) return { ok: false, message: t("ui.otherTab") };
    const r = importText(text);
    if (!r.ok) {
      return {
        ok: false,
        message: t("ui.import.error", { reason: t(`ui.import.reason.${r.reason}`) }),
      };
    }
    // 読み込む前の状態をスナップショットに残す（別のタブが書いていたら読み込まない）
    if (!this.saver.snapshotNow()) return { ok: false, message: t("ui.otherTab") };
    this.game.replaceState(r.state);
    this.balanceNotice = r.state.balanceRev < BALANCE_REV;
    this.saver.saveNow();
    this.refresh();
    this.toast(done);
    return { ok: true };
  }

  dismissBalanceNotice(): void {
    this.markBalanceRead();
    this.saver.saveNow();
  }

  private markBalanceRead(): void {
    this.balanceNotice = false;
    if (this.game.state.balanceRev < BALANCE_REV) this.game.state.balanceRev = BALANCE_REV;
  }

  askReset(): void {
    if (this.balanceNotice) this.dismissBalanceNotice();
    const earlier = this.saver.beforeReset();
    this.resetKeepsEarlier = !!earlier && slotIsAhead(earlier.state, this.game.state);
    this.resetConfirm = true;
  }

  cancelReset(): void {
    this.resetConfirm = false;
  }

  startOver(): boolean {
    this.resetConfirm = false;
    if (!this.canSave) return false;
    // いまの工場を「はじめから」の前の工場として残す（間引かれない。「やり直す前の工場に戻す」で戻せる）。
    // 残せなければ（別のタブが書いていた・保存できない）やり直さない
    const kept = this.saver.keepBeforeReset();
    if (kept === "otherTab" || kept === "failed") {
      this.refresh();
      this.toast(kept === "otherTab" ? t("ui.otherTab") : t("ui.reset.keepFailed"));
      return false;
    }
    this.hasBeforeReset = true;
    this.saver.snapshotNow();
    this.game.replaceState(newGame(Date.now()));
    // 前の工場の「おかえり」は新しいゲームには関係ない
    this.welcome = null;
    // はじめからの人には 1 台ずつの値段を見せる（案内のドリルの行が「×100」で押せない、とならないように）
    this.buyAmount = 1;
    saveBuyAmount(1);
    this.map.jumpToFrontier();
    this.balanceNotice = false;
    this.saver.saveNow();
    this.refresh();
    this.toast(t("ui.reset.done"));
    return true;
  }

  askRestore(): void {
    this.restoreConfirm = true;
  }

  cancelRestore(): void {
    this.restoreConfirm = false;
  }

  restoreBeforeReset(): boolean {
    this.restoreConfirm = false;
    if (!this.canSave) return false;
    const kept = this.saver.beforeReset();
    if (!kept) {
      this.hasBeforeReset = false;
      return false;
    }
    // いまの工場はスナップショットへ（別のタブが書いていたら戻さない）
    if (!this.saver.snapshotNow()) {
      this.refresh();
      this.toast(t("ui.otherTab"));
      return false;
    }
    this.game.replaceState(kept.state);
    this.welcome = null;
    this.map.jumpToFrontier();
    this.balanceNotice = kept.state.balanceRev < BALANCE_REV;
    this.saver.saveNow();
    this.refresh();
    this.toast(t("ui.restore.done"));
    return true;
  }

  hideGuide(): void {
    this.act((g) => g.setGuideHidden(true));
    this.saver.saveNow();
  }

  showGuide(): void {
    this.act((g) => g.setGuideHidden(false));
    this.saver.saveNow();
  }

  destroy(): void {
    clearInterval(this.timer);
    for (const off of this.offs.splice(0)) off();
  }
}

/** HUD の状態。$state を 10Hz で更新する。 */
export function createHud(
  game: Game,
  map: MapView,
  saver: HudSaver,
  getSaveStatus: () => SaveStatus | null,
): HudModel {
  return new Hud(game, map, saver, getSaveStatus);
}

/** ダイアログを開いたら、下部の最初のボタン（やめる・コピー）へフォーカスを移す。 */
export function focusDialog(node: HTMLElement): void {
  const buttons = node.querySelectorAll<HTMLButtonElement>(".buttons button");
  (buttons[0] ?? node.querySelector("button"))?.focus();
}
