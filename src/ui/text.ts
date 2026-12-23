// HUD の表示のあちこちで使う文字（お金と、定義の名前）。純粋（DOM に触らない）。
import { byId, t } from "../content";
import { formatCount } from "../core/numbers";

/** 値段などのお金「1.23万 G」。100 G 未満でも小数は出さない（formatCount）。 */
export const moneyText = (n: number): string => t("ui.moneyValue", { n: formatCount(n) });

/** 定義の一覧（層・機械・部品など）から、id の名前。一覧に無い id なら id のまま出す。 */
export function nameOf(list: readonly { id: string; nameKey: string }[], id: string): string {
  const def = byId(list, id);
  return def ? t(def.nameKey) : id;
}
