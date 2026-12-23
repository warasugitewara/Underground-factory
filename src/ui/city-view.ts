// ショップの「都市」タブ（工場都市：Ruling AW）の表示（純粋。DOM に触らない）。hud-view.ts の buildView から呼ぶ。
import { t } from "../content";
import type { Content } from "../content";
import { cityComplete, cityRemaining, cityUnlocked, currentCityStage } from "../core/city";
import { formatCount } from "../core/numbers";
import type { GameState } from "../core/types";
import { recordTime } from "./records";
import { moneyText } from "./text";

export type CityStageState = "done" | "building" | "locked";
export interface CityStageRow {
  /** 1 から。 */
  n: number;
  name: string;
  desc: string;
  state: CityStageState;
  /** 建てている段階だけ：注ぎ込んだ割合（0..1）と「{have}/{need} G」。 */
  progress: { ratio: number; text: string } | null;
}
export interface PourButton {
  /**
   * "10" / "50" / "all" / "rest"（e2e と押したときの目印）。"finish" は残りが 0 の段階（書き換えたセーブや、
   * 値段が下がって読み込みで値段ちょうどにそろえた段階）を、払わずに完成させるボタン。
   */
  id: "10" | "50" | "all" | "rest" | "finish";
  label: string;
  /** 押すと注ぎ込むお金（持っているお金と残りまで）。 */
  amount: number;
  amountText: string;
  enabled: boolean;
}
export interface CityView {
  title: string;
  desc: string;
  stages: CityStageRow[];
  /** 注ぎ込むボタン（全部建てたら null）。 */
  pour: PourButton[] | null;
  pourTitle: string;
  /** 全部建てたら、完成までのプレイ時間の一行。 */
  record: string | null;
}

/** 「都市」タブを出すか（2周目から）。 */
export function cityTab(s: GameState): boolean {
  return cityUnlocked(s);
}

/**
 * 注ぎ込むボタン：いまのお金の 10%・50%・全部（どれも残りまで）。残りがいまのお金より少ないときは、
 * ちょうど残りを入れる「残り」も出す。
 */
export function pourButtons(s: GameState, c: Content): PourButton[] | null {
  const left = cityRemaining(s, c);
  if (currentCityStage(s, c) === null) return null;
  // もう値段の分まで注いである：どのボタンも 0 で押せなくなるので、払わずに完成させるボタンだけ出す
  // （Game.pourCity → core の pourCity が、残り 0 なら払わずに完成させる）
  if (!(left > 0)) {
    return [
      {
        id: "finish",
        label: t("ui.city.finish"),
        amount: 0,
        amountText: moneyText(0),
        enabled: true,
      },
    ];
  }
  const have = Math.max(0, s.money);
  const button = (id: PourButton["id"], label: string, want: number): PourButton => {
    const amount = Math.min(want, left);
    return { id, label, amount, amountText: moneyText(amount), enabled: amount > 0 };
  };
  const out = [
    button("10", t("ui.city.pct", { pct: 10 }), have * 0.1),
    button("50", t("ui.city.pct", { pct: 50 }), have * 0.5),
    button("all", t("ui.city.all"), have),
  ];
  if (left > 0 && left < have) out.push(button("rest", t("ui.city.rest"), left));
  return out;
}

/**
 * 完成までのプレイ時間の一行。いちばん短い記録は、はじめての完成と違う（同じ文字にならない）ときだけ添える
 * （都市は移転しても残り、プレイ時間は全体の時間なので、ふつうは同じになる）。
 */
function recordLine(cleared: number | null, best: number | null): string | null {
  if (cleared === null) return null;
  const time = recordTime(cleared);
  const bestText = best === null ? time : recordTime(best);
  if (bestText === time) return t("ui.city.recordOnly", { time });
  return t("ui.city.record", { time, best: bestText });
}

export function cityView(s: GameState, c: Content): CityView {
  const cur = currentCityStage(s, c);
  const stages = c.city.map((d, i): CityStageRow => {
    const state: CityStageState = i < s.city.built ? "done" : i === cur ? "building" : "locked";
    const have = state === "building" ? Math.min(s.city.poured, d.cost) : 0;
    return {
      n: i + 1,
      name: t(`city.${i + 1}.name`),
      desc: t(`city.${i + 1}.desc`),
      state,
      progress:
        state === "building"
          ? {
              ratio: d.cost > 0 ? have / d.cost : 0,
              text: t("ui.city.progress", { have: formatCount(have), need: formatCount(d.cost) }),
            }
          : null,
    };
  });
  const done = cityComplete(s, c);
  const record = done ? recordLine(s.city.clearedAtPlayMs, s.city.bestClearMs) : null;
  return {
    title: t("ui.city.title"),
    desc: t("ui.city.desc"),
    stages,
    pour: pourButtons(s, c),
    pourTitle: t("ui.city.pour"),
    record,
  };
}
