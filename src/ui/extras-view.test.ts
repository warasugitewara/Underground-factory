// ショップの「地底」タブと効果チップ（ワーム・季節の鉱石・工房）。
import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { Game, seededRng } from "../core/game";
import { computeRates } from "../core/rates";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { chips } from "./chips";
import { extraChips, extrasUnlocked, extrasView, netMoneyPerSec } from "./extras-view";
import { buildView } from "./hud-view";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).getTime();

function factory(now = day(2026, 11, 5)): GameState {
  const s = newGame(now);
  s.depth = 350;
  s.cat.mood = 0;
  s.fever.nextSpawnAt = 1e15;
  s.cat.nextFindAt = 1e15;
  const add = (type: string, layer: string, n: number) => {
    for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
  };
  for (const l of ["iron", "gold"]) {
    add("drill", l, 20);
    add("belt", l, 20);
    add("smelter", l, 10);
    add("gen-coal", l, 4);
  }
  add("ship-depot", "surface", 30);
  return s;
}

describe("the extras tab", () => {
  it("shows up from the season depth, or once something is in use", () => {
    const s = newGame(0);
    expect(extrasUnlocked(s)).toBe(false);
    s.seasons.found.push("newyear-1");
    expect(extrasUnlocked(s)).toBe(true);
    const t = newGame(0);
    t.depth = BALANCE.season.depth;
    expect(extrasUnlocked(t)).toBe(true);
  });
  it("is built only while it is open", () => {
    const g = new Game({ content: CONTENT, state: factory(), rng: seededRng(1) });
    expect(buildView(g, null, 1, "machines").extras).toBeNull();
    expect(buildView(g, null, 1, "extras").extras).not.toBeNull();
    expect(buildView(g, null, 1, "extras").extrasTab).toBe(true);
  });
  it("before anything is bought: the nest and the workshop can be bought", () => {
    const s = factory();
    s.money = 0;
    const x = extrasView(s, CONTENT, computeRates(s, CONTENT));
    expect(x.worm.locked).toBeNull();
    expect(x.worm.open).toMatchObject({ affordable: false });
    expect(x.craft.build).toMatchObject({ affordable: false });
    expect(x.craft.level).toBeNull();
    expect(x.craft.parts).toEqual([]);
    expect(x.season.now).toContain("クリスマス");
    expect(x.season.active).toBeNull();
  });
  it("too shallow: both say at which depth they open", () => {
    const s = newGame(0);
    s.depth = 60;
    const x = extrasView(s, CONTENT, computeRates(s, CONTENT));
    expect(x.worm.locked).toContain(String(BALANCE.worm.depth));
    expect(x.craft.locked).toContain(String(BALANCE.craft.depth));
    expect(x.season.locked).toBeNull();
  });
  it("lists the worms, the parts with their rate, and the part upgrades", () => {
    const s = factory();
    s.money = 1e12;
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(2) });
    expect(g.openWormNest()).toBe(true);
    expect(g.buyWorkshop()).toBe(true);
    s.worms.list.push({
      id: 1,
      layer: "iron",
      u: 0.5,
      v: 0.5,
      eaten: 100,
      since: s.now,
      golden: true,
    });
    s.craft.stock = { gear: 150 };
    const x = extrasView(s, CONTENT, computeRates(s, CONTENT));
    expect(x.worm.list).toEqual([{ id: 1, golden: true, text: expect.stringContaining("倒す") }]);
    expect(x.worm.popAll).not.toBeNull();
    expect(x.craft.parts.map((p) => [p.id, p.on])).toEqual([
      ["gear", true],
      ["circuit", false],
      ["core", false],
    ]);
    // マグマの層には着いていない
    expect(x.craft.parts[2]!.note).not.toBeNull();
    expect(x.craft.cost).not.toBeNull();
    const gearbox = x.craft.upgrades.find((u) => u.id === "gear-gearbox")!;
    expect(gearbox.affordable).toBe(true);
    expect(gearbox.costText).toContain("歯車");
  });
  it("the money per second shown is net of the worms and the workshop", () => {
    const s = factory();
    const r = computeRates(s, CONTENT);
    expect(netMoneyPerSec(s, CONTENT, r)).toBe(r.moneyPerSec);
    s.worms.list.push({
      id: 1,
      layer: "iron",
      u: 0.5,
      v: 0.5,
      eaten: 0,
      since: s.now,
      golden: false,
    });
    expect(netMoneyPerSec(s, CONTENT, r)).toBeCloseTo(r.moneyPerSec * (1 - BALANCE.worm.suck), 6);
    s.craft.level = 1;
    s.craft.make = ["gear"];
    expect(netMoneyPerSec(s, CONTENT, r)).toBeLessThan(r.moneyPerSec * (1 - BALANCE.worm.suck));
  });
});

describe("extra chips", () => {
  it("show the season while it lasts and the worms while they suck", () => {
    const s = factory(day(2026, 10, 30));
    expect(extraChips(s, CONTENT).map((c) => c.key)).toEqual(["season"]);
    expect(extraChips(s, CONTENT)[0]!.label).toBe("ハロウィン（10月31日まで）");
    s.worms.list.push({
      id: 1,
      layer: "iron",
      u: 0.5,
      v: 0.5,
      eaten: 0,
      since: s.now,
      golden: false,
    });
    expect(chips(s, CONTENT, 1).map((c) => c.key)).toContain("worms");
    const out = factory(day(2026, 11, 5));
    expect(extraChips(out, CONTENT)).toEqual([]);
  });
});
