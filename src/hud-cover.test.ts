import { describe, expect, it } from "vite-plus/test";
import { coverOf, topCoverOf, type Box } from "./hud-cover";

const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});
/** 地図は、画面の左上から (100, 50) ずれたところに 1000×600。 */
const MAP = box(100, 50, 1000, 600);
const NONE = { top: 0, right: 0, bottom: 0, left: 0 };

describe("coverOf (how much of each map edge the HUD hides)", () => {
  it("is 0 on every edge without a HUD", () => {
    expect(coverOf(MAP, [])).toEqual(NONE);
  });

  it("counts a tall panel from the nearer side", () => {
    expect(coverOf(MAP, [box(800, 60, 290, 580)])).toEqual({ ...NONE, right: 300 });
    expect(coverOf(MAP, [box(110, 60, 40, 200)])).toEqual({ ...NONE, left: 50 });
  });

  it("counts a wide panel from the top or the bottom, whichever is nearer", () => {
    expect(coverOf(MAP, [box(110, 60, 400, 40)])).toEqual({ ...NONE, top: 50 });
    expect(coverOf(MAP, [box(100, 450, 1000, 200)])).toEqual({ ...NONE, bottom: 200 });
  });

  it("treats a square as wide, and one right in the middle as at the left or the bottom", () => {
    expect(coverOf(MAP, [box(110, 60, 50, 50)])).toEqual({ ...NONE, top: 60 });
    expect(coverOf(MAP, [box(575, 325, 50, 50)])).toEqual({ ...NONE, bottom: 325 });
    expect(coverOf(MAP, [box(580, 300, 40, 100)])).toEqual({ ...NONE, left: 520 });
  });

  it("keeps the widest cover of each edge", () => {
    const panels = [box(110, 60, 400, 40), box(110, 60, 200, 70), box(900, 60, 190, 500)];
    expect(coverOf(MAP, panels)).toEqual({ ...NONE, top: 80, right: 200 });
  });
});

describe("topCoverOf (how far the ground may be pulled down)", () => {
  it("is 0 when nothing is in the way", () => {
    expect(topCoverOf(MAP, [])).toBe(0);
    expect(topCoverOf(MAP, [box(100, 0, 200, 50)])).toBe(0);
  });

  it("reaches below the lowest panel, plus a gap, in whole pixels", () => {
    expect(topCoverOf(MAP, [box(110, 60, 400, 40), box(110, 104, 200, 26.2)])).toBe(87);
  });
});
