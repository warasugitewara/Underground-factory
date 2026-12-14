import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { allSprites, getSprite, slotSpriteName, tintOre } from "./registry";
import { toRgba } from "./build";

const REQUIRED: Record<string, number> = {
  hq: 2,
  "cat-house": 1,
  "ship-depot": 4,
  drill: 2,
  "drill-fast": 2,
  digger: 2,
  belt: 4,
  cart: 4,
  smelter: 2,
  "blast-furnace": 2,
  sorter: 2,
  elevator: 2,
  "gen-coal": 2,
  "gen-hydro": 2,
  "gen-geo": 2,
  "auto-feeder": 2,
  "ancient-machine": 2,
  ore: 1,
  ingot: 1,
  "fever-vein": 2,
  "dig-face": 2,
  "dig-pick": 3,
  "headframe-wheel": 4,
  smoke: 1,
  flag: 3,
  worker: 4,
  sun: 1,
  moon: 1,
  "workshop-1": 2,
  "workshop-2": 2,
  "workshop-3": 2,
  "city-1": 2,
  "city-2": 2,
  "city-3": 2,
  "city-4": 2,
  "city-5": 2,
  "cat-walk": 4,
  "cat-sleep": 2,
  "cat-eat": 2,
  "cat-pet": 2,
  "cat-heart": 1,
  "cat-hiss": 2,
  "cat-angry": 1,
  warn: 1,
  "ship-depot-small": 1,
  "hq-small": 1,
  "blast-furnace-small": 2,
  "ore-small": 1,
  "ingot-small": 1,
  "tier-2": 1,
  "tier-3": 1,
  worm: 2,
  "worm-gold": 2,
};

describe("art", () => {
  it("every sprite has consistent frame sizes and only palette chars", () => {
    for (const s of allSprites()) {
      expect(s.frames.length, s.name).toBeGreaterThan(0);
      for (const f of s.frames) {
        expect(f.length, s.name).toBe(s.h);
        for (const row of f) {
          expect(row.length, s.name).toBe(s.w);
          for (const ch of row) {
            expect(ch === "." || ch in s.palette, `${s.name} '${ch}'`).toBe(true);
          }
        }
      }
    }
  });
  it("names are unique and required sprites exist with frame counts", () => {
    const names = allSprites().map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const [n, c] of Object.entries(REQUIRED)) {
      expect(getSprite(n).frames.length, n).toBe(c);
    }
  });
  it("toRgba makes '.' transparent and maps colors", () => {
    const def = { name: "t", w: 2, h: 1, palette: { a: "#ff8000" }, frames: [["a."]], fps: 0 };
    const px = toRgba(def, 0);
    expect(px.length).toBe(8);
    expect(Array.from(px)).toEqual([255, 128, 0, 255, 0, 0, 0, 0]);
  });
  it("null palette entries are transparent", () => {
    const def = { name: "t", w: 1, h: 1, palette: { a: null }, frames: [["a"]], fps: 0 };
    expect(Array.from(toRgba(def, 0))).toEqual([0, 0, 0, 0]);
  });
  it("every MachineDef.sprite exists in the registry", () => {
    for (const m of CONTENT.machines) {
      expect(() => getSprite(m.sprite), m.sprite).not.toThrow();
    }
  });
  it("every machine has a 16x16 sprite for its map slot (one pixel density on the map)", () => {
    for (const m of CONTENT.machines) {
      const def = getSprite(slotSpriteName(m.sprite));
      expect([def.w, def.h], m.id).toEqual([16, 16]);
    }
    expect(slotSpriteName("drill")).toBe("drill");
    expect(slotSpriteName("ship-depot")).toBe("ship-depot-small");
  });
  it("belt items are 8x8 and tintable like the big ore", () => {
    for (const n of ["ore-small", "ingot-small"]) {
      const base = getSprite(n);
      expect([base.w, base.h], n).toEqual([8, 8]);
      const t = tintOre(base, "#336699");
      expect(t.frames).toEqual(base.frames);
      expect(base.frames.join("")).toMatch(/[Yyz]/);
    }
  });
  it("has a ground sprite (2 variants) for every layer", () => {
    for (const l of CONTENT.layers) {
      expect(getSprite(`ground-${l.id}`).frames.length).toBe(2);
    }
  });
  it("getSprite throws for unknown names", () => {
    expect(() => getSprite("nope")).toThrow();
  });
  it("tintOre recolors only the tint keys", () => {
    const base = getSprite("ore");
    const t = tintOre(base, "#336699");
    expect(t.frames).toEqual(base.frames);
    expect(Object.values(t.palette)).toContain("#336699");
    expect(t.palette).not.toBe(base.palette);
  });
});
