// 着いた層の、動かない絵：掘り抜いた広間と横穴、工程の見出しと矢印、縦穴の脇の「↑出荷へ」。
import { Graphics, type Text } from "pixi.js";
import { t } from "../content/strings";
import { drawArrow, label, shade } from "./draw-helpers";
import { lineMarks, PX, type LayerGeometry } from "./scene-logic";
import { ZONES } from "./world";

/** 工程の見出しと矢印の色（流れの工程は琥珀、電力は青緑）。 */
const LINE_COLOR = 0xffd98a;
const POWER_COLOR = 0x8fe3dc;

/** 広間と横穴。colorAlt：層の色。 */
export function hallGraphics({ hall, tunnel }: LayerGeometry, colorAlt: number): Graphics {
  const g = new Graphics();
  const inside = shade(colorAlt, 0.55);
  g.rect(tunnel.x, tunnel.y, tunnel.w + 8, tunnel.h).fill(inside);
  g.rect(hall.x, hall.y, hall.w, hall.h).fill(inside);
  // 奥の壁の陰影
  g.rect(hall.x, hall.y, hall.w, 10).fill({ color: 0x000000, alpha: 0.25 });
  g.rect(hall.x, hall.y + hall.h - 8, hall.w, 8).fill(shade(colorAlt, 0.3));
  g.rect(tunnel.x, tunnel.y + tunnel.h - 8, tunnel.w, 8).fill(shade(colorAlt, 0.3));
  // 支保工：広間の両端と、流れの工程と電力の境目（工程の間の矢印の場所は空けておく）
  const pillars = [
    hall.x + 2,
    Math.round((ZONES.smelt.x1 + ZONES.power.x0) / 2) - 4,
    hall.x + hall.w - 10,
  ];
  for (const x of pillars) {
    g.rect(x, hall.y, 8, hall.h - 8).fill(0x5a3a1e);
    g.rect(x + 1, hall.y, 2, hall.h - 8).fill(0x8a5a30);
  }
  g.rect(hall.x, hall.y, hall.w, 6).fill(0x5a3a1e);
  // 明かりは天井の梁に、工程の区画の上ごとに 1 つ
  for (const z of Object.values(ZONES)) {
    const x = Math.round((z.x0 + z.x1) / 2) - 3;
    g.circle(x + 3, hall.y + 10, 26).fill({ color: 0xf2a33a, alpha: 0.07 });
    g.rect(x, hall.y + 6, 6, 4).fill(0xffd98a);
  }
  return g;
}

/** 工程の見出し（採掘 → 運搬 → 精錬、電力）と「↑出荷へ」。top：層の上端。 */
export function lineMarkViews(top: number): Array<Graphics | Text> {
  const m = lineMarks(top);
  const g = new Graphics();
  const out: Array<Graphics | Text> = [g];
  for (const h of m.headers) {
    const tx = label(t(`stage.${h.stage}`), 14, h.stage === "power" ? POWER_COLOR : LINE_COLOR);
    tx.anchor.set(0.5);
    tx.position.set(h.x, h.y);
    out.push(tx);
  }
  for (const a of m.arrows) drawArrow(g, a.x, a.y, "right", LINE_COLOR);
  const ship = label(t("map.toShip"), 13, LINE_COLOR);
  ship.anchor.set(0, 0.5);
  // 矢印（幅 10 ドット）＋すき間＋文字を、まとめて toShip の中心に
  const total = 10 * PX + 4 + ship.width;
  const x0 = Math.round(m.toShip.x - total / 2);
  drawArrow(g, x0 + 5 * PX, m.toShip.y, "up", LINE_COLOR);
  ship.position.set(x0 + 10 * PX + 4, m.toShip.y);
  out.push(ship);
  return out;
}
