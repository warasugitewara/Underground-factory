// 地図に出す、いまの生産：レートを間引いて聞き、変わったときだけ、いまの数字とベルトの速さを作り直す。
import type { Content } from "../content/types";
import { liveFor, type LiveView } from "../core/live";
import type { LayerLine } from "../core/rates";
import type { GameLike } from "./map-view";
import { BeltClock } from "./scene-logic";

/** 生産レートは毎フレームでなくてよい（重い計算を間引く）。 */
export const RATES_EVERY_S = 0.25;

export class LiveRates {
  readonly belts = new BeltClock();
  /** 層ごとの流れ。 */
  lines: LayerLine[] = [];
  /** いまの数字。最初の update までは無い。レートが変わらないあいだは同じもの。 */
  live: LiveView | null = null;
  /** 前に聞いてからの秒（はじめのフレームではすぐ聞く）。 */
  private age = Infinity;

  constructor(
    private readonly game: Pick<GameLike, "state" | "rates">,
    private readonly c: Content,
  ) {}

  /** 毎フレーム。 */
  update(dt: number): void {
    this.age += dt;
    if (this.age >= RATES_EVERY_S) {
      this.age = 0;
      this.read();
    }
    this.belts.advance(dt);
  }

  private read(): void {
    const r = this.game.rates();
    const live = liveFor(this.game.state, this.c, r);
    if (live === this.live) return;
    this.live = live;
    this.lines = r.lines;
    this.belts.setRates(r.lines, r.powerEfficiency);
  }
}
