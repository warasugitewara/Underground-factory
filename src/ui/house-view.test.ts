import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { newGame } from "../core/state";
import { buildHouseView } from "./house-view";
import { compose, FLOOR_SLOTS, ROOM_H, ROOM_W, roomPieces, WALL_SLOTS } from "./house-room";

const fresh = () => newGame(0);
/** 2周目（家具を買える）。 */
const second = () => {
  const s = newGame(0);
  s.stats.relocations = 1;
  return s;
};

describe("家の中の画面の中身", () => {
  it("はじめは家具0個、次の2つだけ名前が見え、ほかは？？？", () => {
    const v = buildHouseView(fresh(), CONTENT);
    expect(v.owned).toContain("家具 0/12個");
    expect(v.owned).toContain("+0%");
    expect(v.slots).toBe("壁 0/3・床 0/3");
    expect(v.rows.map((r) => r.hidden)).toEqual([
      false,
      false,
      ...Array<boolean>(CONTENT.furniture.length - 2).fill(true),
    ]);
    expect(v.rows[0]!.name).toBe("猫のクッション");
    expect(v.rows[0]!.bonus).toBe("置くと：猫の機嫌が下がる速さ ×0.75");
    expect(v.rows[2]!.name).toBe("？？？");
    expect(v.rows.every((r) => !r.canBuy)).toBe(true);
    expect(buildHouseView(second(), CONTENT)).toMatchObject({ open: true, locked: null });
  });
  it("はじめての周回では、お金があっても買えず、2周目からと書く", () => {
    const s = fresh();
    s.money = 1e20;
    const v = buildHouseView(s, CONTENT);
    expect(v.open).toBe(false);
    expect(v.locked).toContain("2周目");
    expect(v.rows.some((r) => r.canBuy)).toBe(false);
    expect(v.coats.filter((o) => o.unlocked).length).toBe(5);
  });
  it("お金があれば買える。持てば所持ボーナスが出て、次の家具の名前が見える", () => {
    const s = second();
    s.money = 1e6;
    expect(buildHouseView(s, CONTENT).rows[0]!.canBuy).toBe(true);
    s.house.owned = ["cushion", "clock"];
    s.house.placed = ["cushion"];
    const v = buildHouseView(s, CONTENT);
    expect(v.owned).toContain("家具 2/12個");
    expect(v.owned).toContain("+2%");
    expect(v.slots).toBe("壁 0/3・床 1/3");
    const [cushion, clock, desk, specimens, stove] = v.rows;
    expect(cushion).toMatchObject({ owned: true, placed: true, canBuy: false });
    expect(clock).toMatchObject({ owned: true, placed: false, canPlace: true, full: false });
    expect([desk!.hidden, specimens!.hidden, stove!.hidden]).toEqual([false, false, true]);
  });
  it("枠がいっぱいなら置けない（full）", () => {
    const s = fresh();
    s.house.owned = ["cushion", "desk", "stove", "tower"];
    s.house.placed = ["cushion", "desk", "stove"];
    const tower = buildHouseView(s, CONTENT).rows.find((r) => r.id === "tower")!;
    expect(tower).toMatchObject({ canPlace: false, full: true });
  });
  it("猫の見た目：はじめは茶トラ・首輪なし。金色と鈴は家具がそろうまで選べない", () => {
    const v = buildHouseView(fresh(), CONTENT);
    expect(v.coats.find((o) => o.selected)?.id).toBe("tabby");
    expect(v.collars.find((o) => o.selected)?.id).toBe("none");
    expect(v.coats.find((o) => o.id === "gold")).toMatchObject({
      unlocked: false,
      lock: "家具12個で",
    });
    expect(v.collars.find((o) => o.id === "bell")).toMatchObject({ unlocked: false });
  });
});

describe("家の中の部屋の絵", () => {
  it("置いた家具は壁・床の枠に、置いた順に並ぶ", () => {
    const s = fresh();
    s.house.owned = ["clock", "map", "desk"];
    s.house.placed = ["map", "desk", "clock"];
    const p = roomPieces(s, CONTENT, 0);
    expect(p[0]!.name).toBe("house-room");
    expect(p.find((x) => x.name === "furniture-map")).toMatchObject(WALL_SLOTS[0]);
    expect(p.find((x) => x.name === "furniture-clock")).toMatchObject(WALL_SLOTS[1]);
    expect(p.find((x) => x.name === "furniture-desk")).toMatchObject(FLOOR_SLOTS[0]);
  });
  it("クッションがあれば猫はその上で寝る。なければ歩く（選んだ見た目で）", () => {
    const s = fresh();
    s.house.coat = "black";
    expect(roomPieces(s, CONTENT, 0).at(-1)!.name).toBe("cat-walk~black~none");
    s.house.owned = ["cushion"];
    s.house.placed = ["cushion"];
    expect(roomPieces(s, CONTENT, 0).at(-1)!.name).toBe("cat-sleep~black~none");
  });
  it("歩く猫は部屋の中を行ったり来たりして、外に出ない", () => {
    const s = fresh();
    for (let t = 0; t < 60; t += 0.7) {
      const cat = roomPieces(s, CONTENT, t).at(-1)!;
      expect(cat.x).toBeGreaterThanOrEqual(0);
      expect(cat.x + 16).toBeLessThanOrEqual(ROOM_W);
    }
  });
  it("重ねた絵は部屋の大きさで、すき間なく塗られている（背景が全面）", () => {
    const px = compose(roomPieces(fresh(), CONTENT, 0));
    expect(px.length).toBe(ROOM_W * ROOM_H * 4);
    for (let i = 3; i < px.length; i += 4) expect(px[i]).toBe(255);
  });
});
