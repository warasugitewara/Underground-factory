import { BALANCE, t } from "../content";
import type { Content, Placement, Unlock } from "../content";
import { machineCost, machineLevelCost, ownedCount } from "../core/actions";
import { canFeed } from "../core/cat";
import { isUnlocked, unlockedLayers } from "../core/dig";
import { collectEffects, isCatHappy, mult } from "../core/effects";
import type { Game } from "../core/game";
import { formatJa } from "../core/numbers";
import type { OfflineReport } from "../core/offline";
import { pendingBlueprints } from "../core/prestige";
import type { NodeStage } from "../core/graph";
import type { GameState } from "../core/types";
import type { MapView } from "../render/map-view";
import type { SaveStatus } from "../save/autosave";
import { exportFileName, importText, toShareText } from "../save/transfer";
import { encode } from "../save/serialize";

/** 未解放の項目は、近いものから何件まで「？？？」で見せるか。 */
const LOCKED_PREVIEW = 3;
/** これより短い留守は「おかえり」を出さない（タブの切り替え程度）。 */
const WELCOME_MIN_MS = 60_000;
const TOAST_MS = 4_000;
const REFRESH_MS = 100;
const MOBILE_QUERY = "(max-width: 767px)";

export type ChipTone = "amber" | "teal" | "warn" | "fever";
export interface Chip {
  key: string;
  label: string;
  tone: ChipTone;
}
export interface ShopRow {
  id: string;
  name: string;
  desc: string;
  /** 所持数（機械）またはレベル（機械のレベル上げ）。 */
  count?: number;
  costText: string;
  affordable: boolean;
  placement?: Placement;
}
export interface LockedRow {
  id: string;
  text: string;
}
export interface LineView {
  layer: string;
  name: string;
  bottleneck: NodeStage | null;
}
export interface HudView {
  money: number;
  moneyPerSec: number;
  orePerSec: number;
  powerUse: number;
  powerGen: number;
  catPoints: number;
  depth: number;
  mood: number;
  catHappy: boolean;
  canFeed: boolean;
  feedCooldownMs: number;
  chips: Chip[];
  layers: { id: string; name: string }[];
  lines: LineView[];
  machines: ShopRow[];
  machinesLocked: LockedRow[];
  upgrades: ShopRow[];
  upgradesLocked: LockedRow[];
  upgradesOwned: number;
  catUpgrades: ShopRow[];
  catUpgradesOwned: number;
  levels: ShopRow[];
  blueprints: { pending: number; unspent: number; total: number };
  bpUpgrades: ShopRow[];
  bpUpgradesLocked: LockedRow[];
  feverSpot: { layer: string; v: number } | null;
}

/** "0:42" 形式。 */
export function clock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

const pct = (mul: number) => Math.round((mul - 1) * 100);
/** 整数で数えるもの（個数・価格・ポイント）。100未満でも小数を出さない。 */
export function formatCount(n: number): string {
  return n < 100 ? String(Math.max(0, Math.floor(n))) : formatJa(n);
}
const money = (n: number) => t("ui.moneyValue", { n: formatCount(n) });

function lockText(u: Unlock | undefined, c: Content): string {
  const parts: string[] = [];
  if (u?.depth) parts.push(t("ui.lock.depth", { depth: u.depth }));
  if (u?.machine) {
    const def = c.machines.find((m) => m.id === u.machine!.id);
    parts.push(
      t("ui.lock.machine", { name: def ? t(def.nameKey) : u.machine.id, count: u.machine.count }),
    );
  }
  if (u?.blueprintUpgrade) {
    const def = c.blueprintUpgrades.find((b) => b.id === u.blueprintUpgrade);
    parts.push(t("ui.lock.blueprint", { name: def ? t(def.nameKey) : u.blueprintUpgrade }));
  }
  return t("ui.locked", { cond: parts.join(t("ui.lock.join")) });
}

function lockedPreview<T extends { id: string; unlock?: Unlock }>(
  defs: T[],
  s: GameState,
  c: Content,
): LockedRow[] {
  return defs
    .filter((d) => !isUnlocked(d.unlock, s))
    .sort((a, b) => (a.unlock?.depth ?? 0) - (b.unlock?.depth ?? 0))
    .slice(0, LOCKED_PREVIEW)
    .map((d) => ({ id: d.id, text: lockText(d.unlock, c) }));
}

function chips(s: GameState, c: Content, powerEfficiency: number): Chip[] {
  const eff = collectEffects(s, c);
  const out: Chip[] = [];
  for (const f of s.fever.active) {
    if (f.endsAt <= s.now) continue;
    out.push({
      key: `fever-${f.kind}-${f.endsAt}`,
      label: t("ui.chip.fever", {
        label: t(`fever.${f.kind}.chip`),
        time: clock(f.endsAt - s.now),
      }),
      tone: "fever",
    });
  }
  if (isCatHappy(s)) {
    const bonus = BALANCE.catBonusPct * mult(eff, { kind: "catBonus" });
    out.push({
      key: "cat",
      label: t("ui.chip.cat", { pct: Math.round(bonus * 100) }),
      tone: "amber",
    });
  }
  if (powerEfficiency < 1) {
    out.push({
      key: "powerShort",
      label: t("ui.chip.powerShort", { pct: Math.floor(powerEfficiency * 100) }),
      tone: "warn",
    });
  }
  const pu = mult(eff, { kind: "powerUse" });
  if (pu < 1)
    out.push({ key: "powerSave", label: t("ui.chip.powerSave", { pct: -pct(pu) }), tone: "teal" });
  if (s.blueprints.total > 0) {
    out.push({
      key: "bp",
      label: t("ui.chip.blueprints", { pct: s.blueprints.total }),
      tone: "amber",
    });
  }
  if (s.achievements.length > 0) {
    out.push({
      key: "ach",
      label: t("ui.chip.achievements", { pct: s.achievements.length }),
      tone: "amber",
    });
  }
  return out;
}

/** ゲームの今の状態から HUD に出すものをまとめる（純粋。DOM に触らない）。 */
export function buildView(game: Game): HudView {
  const s = game.state;
  const c = game.content;
  const r = game.rates();
  const layerName = new Map(c.layers.map((l) => [l.id, t(l.nameKey)]));

  let orePerSec = 0;
  for (const l of r.lines) orePerSec += l.ore + l.ingot;

  const machines: ShopRow[] = c.machines
    .filter((d) => isUnlocked(d.unlock, s))
    .map((d) => {
      const cost = machineCost(d, ownedCount(s, d.id));
      return {
        id: d.id,
        name: t(d.nameKey),
        desc: t(d.descKey),
        count: ownedCount(s, d.id),
        costText: money(cost),
        affordable: s.money >= cost,
        placement: d.placement,
      };
    });

  const upgrades: ShopRow[] = c.upgrades
    .filter((u) => !s.upgrades.includes(u.id) && isUnlocked(u.unlock, s))
    .sort((a, b) => a.cost - b.cost)
    .map((u) => ({
      id: u.id,
      name: t(u.nameKey),
      desc: t(u.descKey),
      costText: money(u.cost),
      affordable: s.money >= u.cost,
    }));

  const catUpgrades: ShopRow[] = c.catUpgrades
    .filter((u) => !s.cat.upgrades.includes(u.id) && isUnlocked(u.unlock, s))
    .sort((a, b) => a.cost - b.cost)
    .map((u) => ({
      id: u.id,
      name: t(u.nameKey),
      desc: t(u.descKey),
      costText: t("ui.cost.catPoints", { n: formatCount(u.cost) }),
      affordable: s.cat.points >= u.cost,
    }));

  const levels: ShopRow[] = c.machines
    .filter((d) => ownedCount(s, d.id) > 0)
    .map((d) => {
      const lv = s.machineLevels[d.id] ?? 0;
      const cost = machineLevelCost(lv);
      return {
        id: d.id,
        name: t(d.nameKey),
        desc: t("ui.level.desc", { pct: lv }),
        count: lv,
        costText: t("ui.cost.catPoints", { n: formatCount(cost) }),
        affordable: s.cat.points >= cost,
      };
    });

  const bpUpgrades: ShopRow[] = c.blueprintUpgrades
    .filter((u) => !s.blueprints.upgrades.includes(u.id) && isUnlocked(u.unlock, s))
    .sort((a, b) => a.cost - b.cost)
    .map((u) => ({
      id: u.id,
      name: t(u.nameKey),
      desc: t(u.descKey),
      costText: t("ui.cost.blueprints", { n: formatCount(u.cost) }),
      affordable: s.blueprints.unspent >= u.cost,
    }));

  const fedAgo = s.now - s.cat.lastFedAt;
  return {
    money: s.money,
    moneyPerSec: r.moneyPerSec,
    orePerSec,
    powerUse: r.powerUse,
    powerGen: r.powerGen,
    catPoints: s.cat.points,
    depth: s.depth,
    mood: s.cat.mood,
    catHappy: isCatHappy(s),
    canFeed: canFeed(s),
    feedCooldownMs: canFeed(s) ? 0 : BALANCE.catFeedCooldownMs - fedAgo,
    chips: chips(s, c, r.powerEfficiency),
    layers: unlockedLayers(s, c).map((l) => ({ id: l.id, name: t(l.nameKey) })),
    lines: r.lines.map((l) => ({
      layer: l.layer,
      name: layerName.get(l.layer) ?? l.layer,
      bottleneck: l.bottleneck,
    })),
    machines,
    machinesLocked: lockedPreview(c.machines, s, c),
    upgrades,
    upgradesLocked: lockedPreview(
      c.upgrades.filter((u) => !s.upgrades.includes(u.id)),
      s,
      c,
    ),
    upgradesOwned: s.upgrades.length,
    catUpgrades,
    catUpgradesOwned: s.cat.upgrades.length,
    levels,
    blueprints: {
      pending: pendingBlueprints(s),
      unspent: s.blueprints.unspent,
      total: s.blueprints.total,
    },
    bpUpgrades,
    bpUpgradesLocked: lockedPreview(
      c.blueprintUpgrades.filter((u) => !s.blueprints.upgrades.includes(u.id)),
      s,
      c,
    ),
    feverSpot: s.fever.spot ? { layer: s.fever.spot.layer, v: s.fever.spot.v } : null,
  };
}

/** 「いまのボトルネック：表土の運搬」の {stage} 部分。出荷は全層共通なので層名を付けない。 */
export function bottleneckText(line: LineView | undefined): string | null {
  if (!line?.bottleneck) return null;
  const stage = t(`stage.${line.bottleneck}`);
  return t("ui.bottleneck", {
    stage: line.bottleneck === "ship" ? stage : t("ui.bottleneck.at", { layer: line.name, stage }),
  });
}

export interface Toast {
  id: number;
  text: string;
  until: number;
}
export interface CameraInfo {
  y: number;
  zoom: number;
  viewH: number;
}
export type ImportOutcome = { ok: true } | { ok: false; message: string };

export interface HudModel {
  readonly game: Game;
  readonly map: MapView;
  /** 10Hz で作り直すスナップショット。 */
  readonly view: HudView;
  readonly saveStatus: SaveStatus | null;
  /** 保存の操作をしてよいか（別のタブで開かれていたら false）。 */
  readonly canSave: boolean;
  readonly welcome: OfflineReport | null;
  readonly toasts: Toast[];
  readonly camera: CameraInfo | null;
  /** 実時間（ms）。「N秒前」の表示に使う。 */
  readonly now: number;
  /** 幅768px未満（スマホ配置）。 */
  readonly mobile: boolean;
  refresh(): void;
  /** ゲームを操作して、すぐに表示を更新する。 */
  act<T>(f: (g: Game) => T): T;
  dismissWelcome(): void;
  /** 上中央に数秒だけお知らせを出す。 */
  toast(text: string): void;
  exportText(): string;
  downloadSave(): void;
  importSave(text: string): ImportOutcome;
  destroy(): void;
}

class Hud implements HudModel {
  view: HudView = $state.raw() as unknown as HudView;
  saveStatus: SaveStatus | null = $state.raw(null);
  welcome: OfflineReport | null = $state.raw(null);
  toasts: Toast[] = $state.raw([]);
  camera: CameraInfo | null = $state.raw(null);
  now: number = $state(0);
  mobile: boolean = $state(false);
  readonly canSave: boolean = $derived(this.saveStatus?.kind !== "otherTab");

  private readonly offs: (() => void)[] = [];
  private readonly timer: ReturnType<typeof setInterval>;
  private nextToast = 1;

  constructor(
    readonly game: Game,
    readonly map: MapView,
    private readonly saver: { saveNow(): void },
    private readonly getSaveStatus: () => SaveStatus | null,
  ) {
    this.refresh();
    this.offs.push(
      game.on("offline", (p) => {
        const rep = p as OfflineReport;
        if (rep.elapsedMs >= WELCOME_MIN_MS && rep.appliedMs > 0) this.welcome = rep;
      }),
      game.on("layerUnlocked", (id) => {
        const l = game.content.layers.find((x) => x.id === id);
        if (l) this.toast(t("ui.layerUnlocked", { layer: t(l.nameKey) }));
      }),
      game.on("achievement", (id) => {
        const a = game.content.achievements.find((x) => x.id === id);
        if (a) this.toast(t("ui.achievementGot", { name: t(a.nameKey) }));
      }),
      map.onCameraChange((cam, v) => {
        this.camera = { y: cam.y, zoom: cam.zoom, viewH: v.h };
      }),
    );
    if (typeof globalThis.matchMedia === "function") {
      const mq = globalThis.matchMedia(MOBILE_QUERY);
      const sync = () => {
        this.mobile = mq.matches;
      };
      sync();
      mq.addEventListener("change", sync);
      this.offs.push(() => mq.removeEventListener("change", sync));
    }
    this.timer = setInterval(() => this.refresh(), REFRESH_MS);
  }

  refresh(): void {
    this.now = Date.now();
    this.view = buildView(this.game);
    this.saveStatus = this.getSaveStatus();
    if (this.toasts.some((x) => x.until <= this.now)) {
      this.toasts = this.toasts.filter((x) => x.until > this.now);
    }
  }

  act<T>(f: (g: Game) => T): T {
    const r = f(this.game);
    this.refresh();
    return r;
  }

  dismissWelcome(): void {
    this.welcome = null;
  }

  toast(text: string): void {
    const now = Date.now();
    this.toasts = [...this.toasts, { id: this.nextToast++, text, until: now + TOAST_MS }].slice(-4);
  }

  exportText(): string {
    return toShareText(this.game.state, Date.now());
  }

  downloadSave(): void {
    const now = Date.now();
    const blob = new Blob([encode(this.game.state, now)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName(now);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  }

  importSave(text: string): ImportOutcome {
    if (!this.canSave) return { ok: false, message: t("ui.otherTab") };
    const r = importText(text);
    if (!r.ok) {
      return {
        ok: false,
        message: t("ui.import.error", { reason: t(`ui.import.reason.${r.reason}`) }),
      };
    }
    this.game.replaceState(r.state);
    this.saver.saveNow();
    this.refresh();
    this.toast(t("ui.import.done"));
    return { ok: true };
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
  saver: { saveNow(): void },
  getSaveStatus: () => SaveStatus | null,
): HudModel {
  return new Hud(game, map, saver, getSaveStatus);
}

/** ダイアログを開いたら、下部の最初のボタン（やめる・コピー）へフォーカスを移す。 */
export function focusDialog(node: HTMLElement): void {
  const buttons = node.querySelectorAll<HTMLButtonElement>(".buttons button");
  (buttons[0] ?? node.querySelector("button"))?.focus();
}
