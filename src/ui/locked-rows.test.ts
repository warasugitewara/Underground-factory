import { describe, expect, it } from "vite-plus/test";
import { CONTENT, type Unlock } from "../content";
import { newGame } from "../core/state";
import { lockedPreview } from "./locked-rows";

const preview = (unlocks: Record<string, Unlock>, s = newGame(0)) =>
  lockedPreview(
    Object.entries(unlocks).map(([id, unlock]) => ({ id, unlock })),
    s,
    CONTENT,
  );
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
const drills = (count: number): Unlock => ({
  stageUnits: { stage: "mine", types: ["drill"], count },
});

describe("lockedPreview (the ？？？ rows)", () => {
  it("shows the nearest three: by depth, then by the machines needed, then by achievements", () => {
    const ach = { achievements: 5 };
    expect(
      ids(
        preview({
          ach,
          d50: drills(50),
          d10: drills(10),
          deep: { depth: 900 },
          near: { depth: 9 },
        }),
      ),
    ).toEqual(["near", "deep", "d10"]);
    expect(ids(preview({ ach, d50: drills(50), d10: drills(10) }))).toEqual(["d10", "d50", "ach"]);
  });

  it("leaves out what is already open", () => {
    const s = newGame(0);
    s.depth = 100;
    expect(ids(preview({ near: { depth: 9 }, deep: { depth: 900 } }, s))).toEqual(["deep"]);
  });

  it("keeps a hidden one out until only its depth is missing, and then asks for nothing else", () => {
    const end = {
      deep: { depth: 900, blueprintUpgrade: "bp-ore-lab", relocations: 1, hidden: true },
    } as const;
    const s = newGame(0);
    expect(preview(end, s)).toEqual([]);
    s.blueprints.upgrades.push("bp-ore-lab");
    expect(preview(end, s)).toEqual([]);
    s.stats.relocations = 1;
    expect(preview(end, s)).toEqual([{ id: "deep", text: "？？？　深さ 900 m で解放" }]);
  });
});
