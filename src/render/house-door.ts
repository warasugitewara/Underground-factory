// 地上の猫小屋（家）の入口：ここを押すと家の中の画面を開く（ui/HouseRoom.svelte）。
import { contains } from "./scene-logic";
import { SURFACE_SPOTS } from "./world";

/** ワールド座標 w が猫小屋の上か（家に入る場所）。 */
export function isHouseDoor(w: { x: number; y: number }): boolean {
  return contains(SURFACE_SPOTS.catHouse, w);
}
