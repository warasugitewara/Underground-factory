import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { CAT_COATS, CAT_COLLARS, HOUSE } from "../content/house";
import { effectSources, mult, collectEffects } from "./effects";
import { Game } from "./game";
import {
  buyFurniture,
  furnitureShown,
  furnitureOpen,
  houseNews,
  visitHouse,
  hasFreeSlot,
  houseEffects,
  lookUnlocked,
  ownedBonus,
  placeFurniture,
  placedIn,
  setCatLook,
  storeFurniture,
} from "./house";
import { machineBreakdown } from "./live";
import { relocate } from "./prestige";
import { ratesFor } from "./rates";
import { newGame } from "./state";

const c = CONTENT;
const ids = (spot: "wall" | "floor") => c.furniture.filter((f) => f.spot === spot).map((f) => f.id);
const cost = (id: string) => c.furniture.find((f) => f.id === id)!.cost;
/** 2周目（家具を買える）のゲーム。 */
const second = () => {
  const s = newGame(0);
  s.stats.relocations = 1;
  return s;
};
const rich = () => {
  const s = second();
  s.money = 1e20;
  return s;
};

describe("furniture content", () => {
  it("has 12 pieces, six for the wall and six for the floor, each pricier than the last", () => {
    expect(c.furniture).toHaveLength(12);
    expect(ids("wall")).toHaveLength(6);
    expect(ids("floor")).toHaveLength(6);
    for (let i = 1; i < c.furniture.length; i++)
      expect(c.furniture[i]!.cost).toBeGreaterThan(c.furniture[i - 1]!.cost);
    expect(new Set(c.furniture.map((f) => f.id)).size).toBe(12);
  });

  it("every piece has a placed bonus, and the looks that need furniture can be reached", () => {
    for (const f of c.furniture) expect(f.effects.length).toBeGreaterThan(0);
    for (const l of [...CAT_COATS, ...CAT_COLLARS])
      expect(l.need).toBeLessThanOrEqual(c.furniture.length);
  });
});

describe("buying and placing", () => {
  it("does nothing until something is bought (a new game has no house effects)", () => {
    const s = newGame(0);
    expect(houseEffects(s, c)).toEqual([]);
    expect(effectSources(s, c).some((x) => x.source === "house")).toBe(false);
  });

  it("cannot buy furniture in the first run (the first run keeps its pace), but can from the second", () => {
    const s = newGame(0);
    s.money = 1e20;
    expect(furnitureOpen(s)).toBe(false);
    expect(buyFurniture(s, c, "cushion")).toBe(false);
    expect(s.house.owned).toEqual([]);
    s.stats.relocations = 1;
    expect(furnitureOpen(s)).toBe(true);
    expect(buyFurniture(s, c, "cushion")).toBe(true);
  });

  it("buys once, pays the price, and places it when a slot is free", () => {
    const s = second();
    s.money = cost("cushion") - 1;
    expect(buyFurniture(s, c, "cushion")).toBe(false);
    s.money = cost("cushion") + 5;
    expect(buyFurniture(s, c, "cushion")).toBe(true);
    expect(s.money).toBe(5);
    expect(s.house.owned).toEqual(["cushion"]);
    expect(s.house.placed).toEqual(["cushion"]);
    s.money = 1e20;
    expect(buyFurniture(s, c, "cushion")).toBe(false);
    expect(buyFurniture(s, c, "unknown")).toBe(false);
  });

  it("does not sell a piece still shown as ？？？, and shows the next one once one is bought", () => {
    const s = rich();
    const [a, b, hidden] = c.furniture.map((f) => f.id);
    expect(furnitureShown(s, c, a!)).toBe(true);
    expect(furnitureShown(s, c, b!)).toBe(true);
    expect(furnitureShown(s, c, hidden!)).toBe(false);
    expect(buyFurniture(s, c, hidden!)).toBe(false);
    expect(s.house.owned).toEqual([]);
    expect(buyFurniture(s, c, a!)).toBe(true);
    expect(furnitureShown(s, c, hidden!)).toBe(true);
    expect(buyFurniture(s, c, hidden!)).toBe(true);
  });

  it("keeps a bought piece in storage when its slots are full, and places it after one is cleared", () => {
    const s = rich();
    const walls = ids("wall");
    // 「？？？」は買えないので安い順に買い、床の家具はしまって床の枠を空けておく（壁を4つ持つまで）
    for (const f of c.furniture) {
      if (s.house.owned.filter((id) => walls.includes(id)).length > HOUSE.slots.wall) break;
      expect(buyFurniture(s, c, f.id)).toBe(true);
      if (f.spot === "floor") storeFurniture(s, f.id);
    }
    expect(placedIn(s, c, "wall").map((f) => f.id)).toEqual(walls.slice(0, HOUSE.slots.wall));
    expect(hasFreeSlot(s, c, "wall")).toBe(false);
    expect(hasFreeSlot(s, c, "floor")).toBe(true);
    const extra = walls[HOUSE.slots.wall]!;
    expect(placeFurniture(s, c, extra)).toBe(false);
    expect(storeFurniture(s, walls[0]!)).toBe(true);
    expect(storeFurniture(s, walls[0]!)).toBe(false);
    expect(placeFurniture(s, c, extra)).toBe(true);
    expect(placeFurniture(s, c, extra)).toBe(false);
    expect(s.house.owned.filter((id) => walls.includes(id))).toHaveLength(HOUSE.slots.wall + 1);
  });

  it("cannot place what it does not own", () => {
    const s = rich();
    expect(placeFurniture(s, c, "clock")).toBe(false);
  });
});

describe("bonuses", () => {
  it("each owned piece adds 1% to all production, placed or not", () => {
    const s = rich();
    buyFurniture(s, c, "cushion");
    buyFurniture(s, c, "clock");
    storeFurniture(s, "clock");
    expect(ownedBonus(s, c)).toBeCloseTo(1.02, 12);
    expect(mult(houseEffects(s, c), { kind: "global" })).toBeCloseTo(1.02, 12);
  });

  it("a placed piece's own bonus works only while it is placed", () => {
    const s = rich();
    // 「？？？」は買えないので、安い順に机まで買う
    for (const id of ["cushion", "clock", "desk"]) expect(buyFurniture(s, c, id)).toBe(true);
    expect(mult(collectEffects(s, c), { kind: "click" })).toBe(2);
    storeFurniture(s, "desk");
    expect(mult(collectEffects(s, c), { kind: "click" })).toBe(1);
    placeFurniture(s, c, "desk");
    expect(mult(collectEffects(s, c), { kind: "click" })).toBe(2);
  });

  it("the stage bonus shows in the machine breakdown as furniture, and rates follow placing and storing", () => {
    const s = rich();
    s.machines.push({ id: 1, type: "drill", layer: "topsoil", slot: 0 });
    s.nextMachineId = 2;
    for (const id of ["cushion", "clock", "desk", "specimens"]) buyFurniture(s, c, id);
    const b = machineBreakdown(s, c, "drill", "topsoil")!;
    const part = b.parts.find((p) => p.key === "house");
    expect(part?.mul).toBeCloseTo(1.5 * 1.04, 12);
    const placed = ratesFor(s, c);
    storeFurniture(s, "specimens");
    const stored = ratesFor(s, c);
    expect(stored).not.toBe(placed);
  });

  it("furniture and the look stay after a relocation", () => {
    const s = rich();
    s.earnedAllTime = 1e20;
    buyFurniture(s, c, "cushion");
    buyFurniture(s, c, "clock");
    setCatLook(s, c, "coat", "black");
    const before = structuredClone(s.house);
    expect(relocate(s)).toBeGreaterThan(0);
    expect(s.house).toEqual(before);
    expect(ownedBonus(s, c)).toBeCloseTo(1.02, 12);
  });
});

describe("the cat's look", () => {
  it("free coats and collars can be picked at once; gold and the bell need furniture", () => {
    const s = rich();
    expect(setCatLook(s, c, "coat", "white")).toBe(true);
    expect(setCatLook(s, c, "coat", "white")).toBe(false);
    expect(setCatLook(s, c, "collar", "red")).toBe(true);
    expect(setCatLook(s, c, "coat", "gold")).toBe(false);
    expect(setCatLook(s, c, "collar", "bell")).toBe(false);
    expect(setCatLook(s, c, "coat", "plaid")).toBe(false);
    const all = c.furniture.map((f) => f.id);
    for (const id of all.slice(0, 6)) buyFurniture(s, c, id);
    expect(lookUnlocked(s, c, "collar", "bell")).toBe(true);
    expect(lookUnlocked(s, c, "coat", "gold")).toBe(false);
    for (const id of all.slice(6)) buyFurniture(s, c, id);
    expect(setCatLook(s, c, "coat", "gold")).toBe(true);
    expect(s.house).toMatchObject({ coat: "gold", collar: "red" });
  });

  it("changing the look changes no number", () => {
    const s = rich();
    const before = collectEffects(s, c);
    setCatLook(s, c, "coat", "black");
    setCatLook(s, c, "collar", "blue");
    expect(collectEffects(s, c)).toEqual(before);
  });
});

describe("Game", () => {
  it("buys, stores, places and changes the look, and says when something changed", () => {
    const g = new Game({ content: c, state: rich() });
    let changes = 0;
    g.on("change", () => changes++);
    expect(g.buyFurniture("clock")).toBe(true);
    expect(g.storeFurniture("clock")).toBe(true);
    expect(g.placeFurniture("clock")).toBe(true);
    expect(g.setCatLook("coat", "gray")).toBe(true);
    expect(g.buyFurniture("clock")).toBe(false);
    expect(changes).toBe(4);
    expect(g.state.house).toMatchObject({ owned: ["clock"], placed: ["clock"], coat: "gray" });
  });
});

describe("telling the player the house can be entered", () => {
  it("shows the hint until the house is entered, then again once furniture can be bought", () => {
    const s = newGame(0);
    expect(houseNews(s)).toBe(true);
    expect(visitHouse(s)).toBe(true);
    expect(houseNews(s)).toBe(false);
    expect(visitHouse(s)).toBe(false);
    // はじめての移転のあと：家具が買えるようになったので、もう一度知らせる
    s.stats.relocations = 1;
    expect(houseNews(s)).toBe(true);
    expect(visitHouse(s)).toBe(true);
    expect(s.house.seen).toBe(2);
    expect(houseNews(s)).toBe(false);
  });

  it("a player who enters first in the second run sees it only once", () => {
    const s = second();
    expect(houseNews(s)).toBe(true);
    visitHouse(s);
    expect(houseNews(s)).toBe(false);
  });

  it("entering the house changes no numbers", () => {
    const s = second();
    const before = collectEffects(s, c);
    visitHouse(s);
    expect(collectEffects(s, c)).toEqual(before);
  });
});
