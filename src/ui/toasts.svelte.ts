// 数秒だけ出すお知らせ：いま出ているものの一覧と、ゲームのどのできごとを知らせるか。
import { byId, t } from "../content";
import type { Game } from "../core/game";
import { formatCount } from "../core/numbers";
import { achievementPct } from "./achievement-list";

const TOAST_MS = 4_000;
/** 一度に出すお知らせの数（古いものから消す）。 */
const MAX_TOASTS = 3;
/** まとめた実績のお知らせに名前を出す数。 */
const TOAST_NAMES = 2;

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

export class Toasts {
  /** いま出ているもの（古い順）。 */
  list: Toast[] = $state.raw([]);
  private nextId = 1;

  add(text: string): void {
    this.push({ id: this.nextId++, text, until: Date.now() + TOAST_MS });
  }

  /** 実績のお知らせ。まだ出ているものがあれば「実績を3つ達成！」のように 1 つにまとめる。 */
  addAchievement(name: string): void {
    const now = Date.now();
    const cur = this.list.find((x) => x.kind === "achievement" && x.until > now);
    if (!cur) {
      this.push({
        id: this.nextId++,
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
    this.list = this.list.map((x) => (x === cur ? merged : x));
  }

  /** now までに時間の来たものを消す。 */
  expire(now: number): void {
    if (this.list.some((x) => x.until <= now)) this.list = this.list.filter((x) => x.until > now);
  }

  private push(toast: Toast): void {
    this.list = [...this.list, toast].slice(-MAX_TOASTS);
  }
}

/** ゲームのできごとをお知らせにする。つないだものを外す関数を返す。 */
export function announceGameEvents(game: Game, toasts: Toasts): (() => void)[] {
  return [
    game.on("layerUnlocked", (id) => {
      const l = byId(game.content.layers, id);
      if (l) toasts.add(t("ui.layerUnlocked", { layer: t(l.nameKey) }));
    }),
    game.on("achievement", (id) => {
      const a = byId(game.content.achievements, id);
      if (a) toasts.addAchievement(t(a.nameKey));
    }),
    game.on("feverSpawn", () => toasts.add(t("ui.fever.spawn"))),
    game.on("catFind", (n) => toasts.add(t("ui.cat.found", { n: formatCount(n) }))),
    game.on("catPoints", (n) => toasts.add(t("ui.cat.pointGot", { n }))),
    game.on("seasonOre", (id) =>
      toasts.add(t("ui.extras.season.found", { name: t(`seasonOre.${id}`) })),
    ),
    // 工場都市（Ruling AW）：段階の完成。全部の完成は、お知らせではなく一度だけの「完成！」（CityClear）
    game.on("cityStage", (i) => toasts.add(t("ui.city.built", { name: t(`city.${i + 1}.name`) }))),
  ];
}
