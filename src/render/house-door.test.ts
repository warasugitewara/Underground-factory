import { describe, expect, it } from "vite-plus/test";
import { isHouseDoor } from "./house-door";
import { SURFACE_SPOTS } from "./world";

describe("家の入口", () => {
  it("地上の猫小屋の上なら家に入る。ほかの建物や地下では入らない", () => {
    const h = SURFACE_SPOTS.catHouse;
    expect(isHouseDoor({ x: h.x + h.w / 2, y: h.y + h.h / 2 })).toBe(true);
    expect(isHouseDoor({ x: h.x - 1, y: h.y + 10 })).toBe(false);
    expect(isHouseDoor({ x: h.x + 10, y: h.y + h.h + 40 })).toBe(false);
    const hq = SURFACE_SPOTS.hq;
    expect(isHouseDoor({ x: hq.x + 10, y: hq.y + 10 })).toBe(false);
  });
});
