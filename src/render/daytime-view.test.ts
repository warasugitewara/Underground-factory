import { describe, it, expect } from "vite-plus/test";
import { moonAt, sunAt } from "../core/daytime";
import { arcPoint } from "./scene-surface";
import { GROUND_Y, WORLD_W } from "./world";

describe("sun and moon on the map", () => {
  it("rise on the left, are highest at the middle and set on the right", () => {
    const rise = arcPoint(sunAt(6));
    const noon = arcPoint(sunAt(12));
    const set = arcPoint(sunAt(18));
    expect(rise.x).toBeLessThan(0);
    expect(set.x).toBeGreaterThan(WORLD_W);
    expect(noon.x).toBeCloseTo(WORLD_W / 2, -1);
    expect(noon.y).toBeLessThan(rise.y);
    // いちばん高くても空の中（上の帯に隠れすぎない）、低くても地平線より上
    expect(noon.y).toBeGreaterThan(24);
    expect(rise.y).toBeLessThan(GROUND_Y - 8);
  });

  it("the moon is at the top at midnight", () => {
    expect(arcPoint(moonAt(0)).y).toBe(arcPoint(sunAt(12)).y);
  });
});
