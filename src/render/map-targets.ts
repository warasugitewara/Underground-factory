// 地図の上の押せるもの（鉱脈・ワーム・猫・猫小屋・掘削面）と、説明の出る機械。
// 押した・マウスを重ねたときに何が起きるかを決める（入力の受け口は map-input.ts、絵は各部品）。
import { byId } from "../content";
import { feverClaimText } from "../content/fever-text";
import { t } from "../content/strings";
import type { Content } from "../content/types";
import { formatJa } from "../core/numbers";
import { tierOf } from "../core/tier";
import type { CameraControl } from "./camera-control";
import { isHouseDoor } from "./house-door";
import type { MapInputHandlers } from "./map-input";
import type { GameLike, MachineHover } from "./map-view";
import type { CatView, FeverSpotView } from "./scene-actors";
import type { Fx } from "./scene-fx";
import { contains } from "./scene-logic";
import type { Machines } from "./scene-machines";
import type { Terrain } from "./scene-terrain";
import { machineAt, type WorldLayout } from "./world";
import type { WormsView } from "./worms-view";

type Pt = { x: number; y: number };

/** 使う部品（テストで代わりのものを渡せるように、使うところだけ）。 */
export interface MapParts {
  game: GameLike;
  content: Content;
  canvas: HTMLCanvasElement;
  camera: Pick<CameraControl, "toWorld">;
  /** いまの配置。 */
  layout: () => WorldLayout;
  /** 動きを減らす設定か。 */
  still: () => boolean;
  terrain: Pick<Terrain, "setHover" | "strike">;
  machines: Pick<Machines, "setFocus">;
  fever: Pick<FeverSpotView, "hit">;
  worms: Pick<WormsView, "hit">;
  cat: Pick<CatView, "hit" | "pet" | "head">;
  fx: Pick<Fx, "float" | "ring" | "chipsAt">;
}

const GOLD = 0xffd98a;
const BRIGHT_GOLD = 0xffe27a;

const gainText = (money: number) => t("map.gain", { money: formatJa(money) });

export class MapTargets implements MapInputHandlers {
  private readonly cardListeners = new Set<(h: MachineHover | null) => void>();
  private readonly houseListeners = new Set<() => void>();
  /** 説明を出している機械の id。 */
  private cardOf: number | null = null;
  /** 自分のタップで掘っているあいだの、押した場所。 */
  private digAt: Pt | null = null;
  private readonly offClick: () => void;

  constructor(private readonly parts: MapParts) {
    // HUD など別の場所からのクリックも、最前線から数字を出す（自分のタップなら押した場所から）
    this.offClick = parts.game.on("click", (r) => {
      parts.terrain.strike(); // つるはしを岩に当てる
      parts.fx.float(gainText(r.money), this.digAt ?? this.faceCenter());
    });
  }

  tap(at: Pt): void {
    const w = this.parts.camera.toWorld(at);
    const act = this.actionAt(w);
    // 機械をタップしたら説明を出す。ほかの場所なら消す
    this.showCard(act ? null : this.machineCard(w, at));
    act?.();
  }

  hover(at: Pt | null, dragging: boolean): void {
    const { camera, terrain, canvas, layout } = this.parts;
    const w = at && camera.toWorld(at);
    const act = w && this.actionAt(w);
    // 掘削面の枠は、上にワームなどが重なっていても光らせる
    terrain.setHover(!!w && contains(layout().digFace, w));
    // ドラッグ中は説明を出さない
    const card = w && !act && !dragging ? this.machineCard(w, at) : null;
    this.showCard(card);
    canvas.style.cursor = act ? "pointer" : card ? "help" : dragging ? "grabbing" : "grab";
  }

  /**
   * 点 w（世界座標）を押したときにすること。押せるものが無ければ null。重なっていれば上に書いたほうが先。
   * 機械（説明を出すだけ）は、どれも無いとき。
   */
  private actionAt(w: Pt): (() => void) | null {
    const { fever, worms, cat, layout } = this.parts;
    const vein = fever.hit(w);
    if (vein) return () => this.claimVein(vein);
    const worm = worms.hit(w);
    if (worm) return () => this.popWorm(worm);
    // 猫は機械より前に描くので、重なる機械より先
    if (cat.hit(w)) return () => this.petCat();
    if (isHouseDoor(w)) return () => this.enterHouse();
    if (contains(layout().digFace, w)) return () => this.dig(w);
    return null;
  }

  // ---- 押したときにすること ----
  private claimVein(at: Pt): void {
    const { game, fx } = this.parts;
    const claim = game.claimFever();
    if (!claim) return;
    fx.float(feverClaimText(claim), at, GOLD, 20);
    if (!claim.comboUp) return;
    // コンボ：大きな「コンボ！×n」と、光の輪とかけら（動きを減らす設定では文字だけ）
    fx.float(t("fx.combo", { n: claim.combo }), { x: at.x, y: at.y - 28 }, BRIGHT_GOLD, 34);
    this.burst(at);
  }
  /** 地底のワーム（C6）：倒して、返ったお金を出す。 */
  private popWorm(worm: Pt & { id: number }): void {
    const { game, fx, still } = this.parts;
    const r = game.popWorm(worm.id);
    if (!r) return;
    const color = r.golden ? BRIGHT_GOLD : 0xe89a9a;
    fx.float(gainText(r.money), worm, color, r.golden ? 26 : 20);
    if (!still()) fx.chipsAt(worm, color);
  }
  /** 猫をなでる（ほとんどは飾りの反応だけ）。 */
  private petCat(): void {
    const { game, cat, fx } = this.parts;
    const r = cat.pet();
    this.count("catPets");
    if (r === "hiss") {
      // しつこくなですぎた：威嚇（飾りだけ）
      this.count("catHisses");
      fx.float(t("map.cat.hiss"), cat.head(), 0xe8836a, 18);
    } else if (r === "pet" && game.petCat()) {
      // ごく低い確率で、猫がごきげんになって短い鉱脈フィーバー
      this.count("catFevers");
      const at = cat.head();
      fx.float(t("fever.cat"), at, GOLD, 20);
      this.burst(at);
    }
  }
  /** 地上の猫小屋（家）の中へ。 */
  private enterHouse(): void {
    for (const cb of this.houseListeners) cb();
  }
  private dig(at: Pt): void {
    const { game, fx } = this.parts;
    this.digAt = at;
    try {
      game.click();
    } finally {
      this.digAt = null;
    }
    fx.chipsAt(at, 0xa39c8c);
  }

  private faceCenter(): Pt {
    const f = this.parts.layout().digFace;
    return { x: f.x + f.w / 2, y: f.y + f.h / 3 };
  }
  /** 金色の光の輪とかけら（動きを減らす設定では出さない）。 */
  private burst(at: Pt): void {
    const { fx, still } = this.parts;
    if (still()) return;
    fx.ring(at, GOLD);
    fx.chipsAt(at, GOLD);
  }
  /** 通しテスト用：起きた回数を属性に写す（canvas の中は DOM から見えない）。 */
  private count(key: "catPets" | "catHisses" | "catFevers"): void {
    const { dataset } = this.parts.canvas;
    dataset[key] = String(Number(dataset[key] ?? 0) + 1);
  }

  // ---- 機械の説明 ----
  /** 点 w（世界座標）の下の機械の説明（「×N」にまとめた分は無し）。screen は出す位置。 */
  private machineCard(w: Pt, screen: Pt): MachineHover | null {
    const { game, content, layout } = this.parts;
    const m = machineAt(layout(), game.state, w);
    const def = m && byId(content.machines, m.type);
    if (!def) return null;
    return { id: m.id, type: m.type, layer: m.layer, tier: tierOf(m), stage: def.stage, screen };
  }
  /** 説明を出す・替える・消す（null）。出していないときに消しても、何も知らせない。 */
  private showCard(h: MachineHover | null): void {
    if (!h && this.cardOf === null) return;
    this.cardOf = h?.id ?? null;
    this.parts.machines.setFocus(this.cardOf);
    for (const cb of this.cardListeners) cb(h);
  }
  hideCard(): void {
    this.showCard(null);
  }

  // ---- 知らせる相手 ----
  onMachineHover(cb: (h: MachineHover | null) => void): () => void {
    this.cardListeners.add(cb);
    return () => this.cardListeners.delete(cb);
  }
  onOpenHouse(cb: () => void): () => void {
    this.houseListeners.add(cb);
    return () => this.houseListeners.delete(cb);
  }
  destroy(): void {
    this.offClick();
    this.cardListeners.clear();
    this.houseListeners.clear();
  }
}
