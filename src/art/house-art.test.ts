import { describe, expect, it } from "vite-plus/test";
import { CAT_COATS, CAT_COLLARS, furniture } from "../content/house";
import { getSprite } from "./registry";
import { CAT_POSES } from "./sprites/cat";
import { catSpriteName } from "./sprites/cat-look";
import { ROOM_FLOOR_Y, ROOM_H, ROOM_W } from "./sprites/house";

describe("家の中の絵", () => {
  it("家具はどれも絵があり、壁は 16x16・床は 24x24", () => {
    for (const f of furniture) {
      const s = getSprite(`furniture-${f.id}`);
      expect([s.w, s.h], f.id).toEqual(f.spot === "wall" ? [16, 16] : [24, 24]);
    }
  });
  it("部屋の背景は床の線より下に床がある大きさ", () => {
    const s = getSprite("house-room");
    expect([s.w, s.h]).toEqual([ROOM_W, ROOM_H]);
    expect(ROOM_FLOOR_Y).toBeLessThan(ROOM_H);
  });
  it("猫の見た目はすべての組み合わせで絵が作れ、形（透明のところ）は元の猫と同じ", () => {
    for (const pose of Object.keys(CAT_POSES) as (keyof typeof CAT_POSES)[]) {
      const base = getSprite(`cat-${pose}`);
      for (const coat of CAT_COATS)
        for (const collar of CAT_COLLARS) {
          const name = catSpriteName(pose, coat.id, collar.id);
          const s = getSprite(name);
          expect(s.frames.length, name).toBe(base.frames.length);
          expect([s.w, s.h], name).toEqual([base.w, base.h]);
          for (let i = 0; i < s.frames.length; i++)
            for (let y = 0; y < s.h; y++)
              for (let x = 0; x < s.w; x++) {
                const a = s.frames[i]![y]![x] === ".";
                const b = base.frames[i]![y]![x] === ".";
                expect(a, `${name} ${i} ${x},${y}`).toBe(b);
              }
        }
    }
  });
  it("とら猫で首輪なしは今までの猫の絵の名前のまま", () => {
    expect(catSpriteName("walk", "tabby", "none")).toBe("cat-walk");
    expect(catSpriteName("sleep", "black", "bell")).toBe("cat-sleep~black~bell");
  });
  it("知らない毛色・首輪は元の色で描く（落ちない）", () => {
    expect(() => getSprite("cat-eat~zzz~qqq")).not.toThrow();
  });
  it("Object の持ち物の名前（constructor など）は毛色・首輪として扱わない", () => {
    expect(catSpriteName("walk", "constructor", "toString")).toBe("cat-walk");
    expect(() => getSprite("cat-eat~constructor~toString")).not.toThrow();
  });
  it("見た目の違いは cat.ts のどの姿勢でも作れて、知らない姿勢は例外", () => {
    for (const pose of Object.keys(CAT_POSES)) {
      expect(getSprite(`cat-${pose}~gray~red`).name).toBe(`cat-${pose}~gray~red`);
    }
    expect(() => getSprite("cat-dance~gray~red")).toThrow(/unknown sprite/);
  });
});
