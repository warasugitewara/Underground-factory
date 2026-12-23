import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { applyOffline } from "./offline";
import { newGame } from "./state";
import { tick } from "./tick";
import type { GameState } from "./types";

/**
 * 全部が動いている工場：鉄の層のライン・部品作り・ワーム2匹と、金の層へもうすぐ届く掘削。
 * 猫の機嫌は満点、フィーバーと猫の見つけものは起きない。
 */
function busy(): GameState {
  const s = newGame(1_000_000);
  s.depth = 299.99;
  const add = (type: string, layer: string, n: number) => {
    for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
  };
  add("drill", "iron", 20);
  add("belt", "iron", 20);
  add("smelter", "iron", 10);
  add("gen-coal", "iron", 4);
  add("ship-depot", "surface", 30);
  add("digger", "frontier", 10);
  s.craft.level = 2;
  s.craft.make = ["gear"];
  const worm = { layer: "iron", u: 0.5, v: 0.5, eaten: 0, since: 0, golden: false };
  s.worms.list = [
    { ...worm, id: 1 },
    { ...worm, id: 2 },
  ];
  s.cat.nextFindAt = Infinity;
  s.fever.nextSpawnAt = Infinity;
  return s;
}

describe("produce", () => {
  it("playing and being away for the same time make exactly the same", () => {
    const ms = 600_000;
    const played = busy();
    const away = busy();
    const ev = tick(played, CONTENT, ms, () => 0.5);
    const report = applyOffline(away, CONTENT, ms);
    const made = (s: GameState) => ({
      money: s.money,
      earned: [s.earnedThisRun, s.earnedAllTime],
      ore: s.oreMinedAllTime,
      depth: s.depth,
      parts: s.craft.stock,
      eaten: s.worms.list.map((w) => w.eaten),
      cat: [s.cat.points, s.cat.pointProgress],
    });
    expect(made(played)).toEqual(made(away));
    expect(ev.newLayers).toEqual(report.newLayers);
    expect(ev.catPoints).toBe(report.catPoints);
    // どれも本当に動いている（0 どうしを比べていない）
    expect(played.money).toBeGreaterThan(0);
    expect(played.oreMinedAllTime).toBeGreaterThan(0);
    expect(ev.newLayers).toEqual(["gold"]);
    expect(played.craft.stock.gear).toBeGreaterThan(0);
    expect(played.worms.list[0]!.eaten).toBeGreaterThan(0);
    expect(played.cat.pointProgress).toBeGreaterThan(0);
  });
});
