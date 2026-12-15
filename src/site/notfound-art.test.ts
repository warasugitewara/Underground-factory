import { describe, expect, it } from "vite-plus/test";
import { getSprite } from "../art/registry";
import {
  CAT_REST_X,
  FLOOR_Y,
  NOT_FOUND_CSS,
  PICK_AT,
  SCENE_W,
  WALL_X,
  framePaths,
  notFoundScene,
} from "./notfound-art";
import { renderNotFound } from "./layout";

/** framePaths の出力を、色ごとのドットの集まりに戻す。 */
function pixels(svg: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of svg.matchAll(/<path fill="([^"]+)" d="([^"]+)"\/>/g)) {
    for (const r of m[2]!.matchAll(/M(-?\d+) (-?\d+)h(\d+)v1h-\d+z/g)) {
      const [x, y, w] = [Number(r[1]), Number(r[2]), Number(r[3])];
      for (let i = 0; i < w; i++) out.set(`${x + i},${y}`, m[1]!);
    }
  }
  return out;
}

function spritePixels(name: string, frame: number): Map<string, string> {
  const def = getSprite(name);
  const out = new Map<string, string>();
  def.frames[frame]!.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]!;
      const col = ch === "." ? null : def.palette[ch];
      if (col) out.set(`${x},${y}`, col);
    }
  });
  return out;
}

describe("404 page scene", () => {
  it("turns each frame of the game's sprites into paths without losing a dot", () => {
    for (const [name, frames] of [
      ["cat-walk", 4],
      ["cat-sleep", 2],
      ["dig-pick", 3],
      ["ground-topsoil", 1],
    ] as const) {
      for (let f = 0; f < frames; f++) {
        expect(pixels(framePaths(getSprite(name), f))).toEqual(spritePixels(name, f));
      }
    }
  });

  it("is decoration only: hidden from screen readers, no script, no outside files", () => {
    const html = notFoundScene();
    expect(html).toMatch(/^<div class="dig404" aria-hidden="true">/);
    expect(html).not.toMatch(/<script|https?:|on\w+=/);
    expect(html).toContain('class="walk"');
    expect(html).toContain('class="nap"');
    expect(html).toContain('class="pick"');
    // 縮めても 1 ドットが崩れないように
    expect(html).toContain('shape-rendering="crispEdges"');
  });

  it("keeps the pick's strike on the rock wall and the cat clear of it", () => {
    const strike = getSprite("dig-pick").frames[2]!;
    let tipX = 0;
    for (const row of strike) {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== "." && row[x] !== "k") tipX = Math.max(tipX, x);
      }
    }
    expect(PICK_AT.x + tipX).toBeGreaterThanOrEqual(WALL_X);
    expect(PICK_AT.y + 40).toBeLessThanOrEqual(FLOOR_Y + 4);
    // 寝ている猫（16 ドット）はつるはしの柄より左
    expect(CAT_REST_X + 16).toBeLessThan(PICK_AT.x + 8);
    expect(WALL_X).toBeLessThan(SCENE_W);
  });

  it("moves only when the reader hasn't asked for less motion", () => {
    const media = "@media (prefers-reduced-motion: no-preference)";
    const start = NOT_FOUND_CSS.indexOf(media);
    const end = NOT_FOUND_CSS.indexOf("@keyframes");
    expect(start).toBeGreaterThan(0);
    for (const m of NOT_FOUND_CSS.matchAll(/animation(-name)?:/g)) {
      expect(m.index).toBeGreaterThan(start);
      expect(m.index).toBeLessThan(end);
    }
    // 止まっているときは寝ている猫だけ見える（歩く猫は隠す）
    expect(NOT_FOUND_CSS.slice(0, start)).toContain(".dig404 .walker { opacity: 0; }");
  });

  it("is part of the 404 page with its own styles", () => {
    const html = renderNotFound("/");
    expect(html).toContain('class="dig404"');
    expect(html).toContain("@keyframes ugf404-walk");
    expect(html.match(/id="ugf404-soil"/g)).toHaveLength(1);
  });
});
