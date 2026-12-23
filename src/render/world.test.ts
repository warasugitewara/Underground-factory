import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { buyMachines, mergeMachines } from "../core/actions";
import { newGame } from "../core/state";
import {
  beltReach,
  SURFACE_H,
  LAYER_H,
  GROUND_Y,
  SURFACE_SPOTS,
  SURFACE_GRID,
  CAT_HOUSE,
  LAYER_STAGES,
  ZONES,
  WORLD_W,
  TILE,
  SLOT,
  ROWS,
  depthToY,
  yToDepth,
  layoutWorld,
  LiveLayout,
  machineAt,
  machinePlacement,
} from "./world";

const withMachines = (list: Array<[string, string]>, depth = 0) => {
  const s = newGame(0);
  s.depth = depth;
  list.forEach(([type, layer], i) => s.machines.push({ id: i + 1, type, layer, slot: 0 }));
  s.nextMachineId = list.length + 1;
  return s;
};

describe("world layout", () => {
  it("depthToY and yToDepth are inverse", () => {
    for (const d of [0, 10, 50, 120, 150, 299, 400]) {
      expect(yToDepth(depthToY(d, CONTENT), CONTENT)).toBeCloseTo(d, 6);
    }
    expect(depthToY(0, CONTENT)).toBe(SURFACE_H);
    expect(depthToY(CONTENT.layers[0]!.endDepth, CONTENT)).toBe(SURFACE_H + LAYER_H);
    expect(depthToY(CONTENT.layers[1]!.startDepth, CONTENT)).toBe(SURFACE_H + LAYER_H);
  });
  it("puts the surface overflow label at the left of its row, away from the cat house hint", () => {
    const cap = SURFACE_GRID.ship.cols * SURFACE_GRID.ship.rows;
    const L = CONTENT.layers[0]!.id;
    const s = withMachines([
      ...Array.from({ length: cap + 5 }, () => ["ship-depot", "surface"] as [string, string]),
      ...Array.from({ length: ZONES.mine.cols * ROWS + 1 }, () => ["drill", L] as [string, string]),
    ]);
    s.machines.forEach((m, i) => (m.slot = i));
    const over = layoutWorld(s, CONTENT).overflow;
    const surface = over.find((x) => x.layer === "surface");
    expect(surface).toMatchObject({ count: 5, align: "start" });
    expect(surface!.at.x).toBe(SURFACE_GRID.ship.x);
    expect(over.find((x) => x.layer === L)).toMatchObject({ count: 1, align: "end" });
  });

  it("the overflow label counts units: a hidden 改良型 counts 10, a 上位型 100", () => {
    const L = CONTENT.layers[0]!.id;
    const cap = ZONES.mine.cols * ROWS;
    // 上位から並ぶので、グリッドを高速ドリルで埋めると、ふつうのドリルはまとめたものでもあふれる
    const s = withMachines([
      ...Array.from({ length: cap }, () => ["drill-fast", L] as [string, string]),
      ["drill", L],
      ["drill", L],
    ]);
    s.machines.forEach((m, i) => (m.slot = i));
    s.machines.push({ id: s.nextMachineId++, type: "drill", layer: L, slot: cap + 2, tier: 2 });
    s.machines.push({ id: s.nextMachineId++, type: "drill", layer: L, slot: cap + 3, tier: 3 });
    const lay = layoutWorld(s, CONTENT);
    expect(lay.slots.size).toBe(cap);
    expect(lay.overflow).toHaveLength(1);
    expect(lay.overflow[0]).toMatchObject({ layer: L, stage: "mine", count: 2 + 10 + 100 });
    // 描いている改良型は数えない（並べきれない分だけ）
    const front = withMachines([]);
    front.machines.push({ id: 1, type: "drill", layer: L, slot: 0, tier: 2 });
    for (let i = 0; i < cap; i++) {
      front.machines.push({ id: i + 2, type: "drill", layer: L, slot: i + 1 });
    }
    expect(layoutWorld(front, CONTENT).overflow[0]).toMatchObject({ count: 1 });
  });

  it("places the higher machines first, not in buying order", () => {
    const L = CONTENT.layers[0]!.id;
    // 買った順：ドリル、高速ドリル、ドリル（まとめた上位型）、ドリル（改良型）
    const s = withMachines([
      ["drill", L],
      ["drill-fast", L],
      ["drill", L],
      ["drill", L],
    ]);
    s.machines[2]!.tier = 3;
    s.machines[3]!.tier = 2;
    const lay = layoutWorld(s, CONTENT);
    const at = (id: number) => lay.slots.get(id)!;
    const order = [2, 3, 4, 1]; // 高速ドリル → 上位型 → 改良型 → ふつう
    const first = at(order[0]!);
    order.forEach((id, i) => {
      expect(at(id).x, `id ${id}`).toBe(first.x + (i % ZONES.mine.cols) * at(id).w);
    });
  });

  it("machines get stable slots per layer and stage; overflow beyond the zone's grid", () => {
    const L = CONTENT.layers[0]!.id;
    const a = layoutWorld(withMachines([["drill", L]]), CONTENT);
    const r1 = a.slots.get(1)!;
    const b = layoutWorld(
      withMachines([
        ["drill", L],
        ["drill", L],
        ["drill", L],
      ]),
      CONTENT,
    );
    expect(b.slots.get(1)).toEqual(r1);
    expect(b.slots.get(2)).not.toEqual(b.slots.get(1));
    expect(b.slots.size).toBe(3);
    const cap = ZONES.mine.cols * ROWS;
    const many = layoutWorld(
      withMachines(Array.from({ length: cap + 3 }, () => ["drill", L] as [string, string])),
      CONTENT,
    );
    expect(many.slots.size).toBe(cap);
    expect(many.overflow).toHaveLength(1);
    expect(many.overflow[0]).toMatchObject({ layer: L, stage: "mine", count: 3 });
    const lay = layoutWorld(withMachines([["drill", L]]), CONTENT);
    expect(lay.slots.get(1)!.x).toBeGreaterThanOrEqual(lay.shaftX);
    const layer = lay.layers[0]!.rect;
    const r = lay.slots.get(1)!;
    expect(r.y).toBeGreaterThanOrEqual(layer.y);
    expect(r.y + r.h).toBeLessThanOrEqual(layer.y + layer.h);
  });
  it("surface and frontier machines are placed", () => {
    const ship = CONTENT.machines.find((m) => m.stage === "ship")!;
    const cat = CONTENT.machines.find((m) => m.stage === "cat")!;
    const dig = CONTENT.machines.find((m) => m.stage === "dig")!;
    const lay = layoutWorld(
      withMachines(
        [
          [ship.id, "surface"],
          [cat.id, "surface"],
          [dig.id, "frontier"],
        ],
        20,
      ),
      CONTENT,
    );
    expect(lay.slots.size).toBe(3);
    expect(lay.slots.get(1)!.y).toBeLessThan(SURFACE_H);
    expect(lay.slots.get(2)!.y).toBeLessThan(SURFACE_H);
    // 掘削機は最前線の岩の上（縦穴の底の部屋）に立つ
    const d = lay.slots.get(3)!;
    expect(d.y + d.h).toBe(lay.digFace.y);
    expect(d.x).toBeGreaterThanOrEqual(lay.digFace.x);
    expect(d.x + d.w).toBeLessThanOrEqual(lay.digFace.x + lay.digFace.w);
    expect(lay.digChamber.y + lay.digChamber.h).toBe(lay.digFace.y);
    expect(d.y).toBeGreaterThanOrEqual(lay.digChamber.y);
  });
  it("a new game keeps the dig face, its chamber and the diggers underground", () => {
    const dig = CONTENT.machines.find((m) => m.stage === "dig")!;
    for (const depth of [0, 5, 13]) {
      const lay = layoutWorld(
        withMachines(
          Array.from({ length: 8 }, () => [dig.id, "frontier"] as [string, string]),
          depth,
        ),
        CONTENT,
      );
      expect(lay.digFace.y, `depth ${depth}`).toBeGreaterThanOrEqual(SURFACE_H);
      expect(lay.digChamber.y, `depth ${depth}`).toBeGreaterThanOrEqual(SURFACE_H);
      for (const r of lay.slots.values())
        expect(r.y, `depth ${depth}`).toBeGreaterThanOrEqual(SURFACE_H);
    }
  });
  it("surface machines stand on the ground in one row, ship by the depot and cat by the cat house", () => {
    const ship = CONTENT.machines.find((m) => m.stage === "ship")!;
    const cat = CONTENT.machines.find((m) => m.stage === "cat")!;
    const list: Array<[string, string]> = [
      ...Array.from({ length: 5 }, () => [ship.id, "surface"] as [string, string]),
      [cat.id, "surface"],
    ];
    const lay = layoutWorld(withMachines(list), CONTENT);
    const ships = [1, 2, 3, 4, 5].map((id) => lay.slots.get(id)!);
    for (const r of ships) {
      expect(r.y + r.h).toBe(GROUND_Y);
      expect(r.x).toBeGreaterThanOrEqual(SURFACE_SPOTS.depot.x + SURFACE_SPOTS.depot.w);
    }
    const c = lay.slots.get(6)!;
    expect(c.y + c.h).toBe(GROUND_Y);
    expect(c.x).toBeGreaterThanOrEqual(CAT_HOUSE.x);
    expect(c.x + c.w).toBeLessThanOrEqual(WORLD_W);
    // 出荷のグリッドは猫小屋の区画の手前で終わる
    const shipEnd = SURFACE_GRID.ship.x + SURFACE_GRID.ship.cols * SLOT;
    expect(shipEnd).toBeLessThanOrEqual(CAT_HOUSE.x);
    // 1 列に収まらない分だけ 2 列目（上の段）へ
    const many = layoutWorld(
      withMachines(
        Array.from(
          { length: SURFACE_GRID.ship.cols + 1 },
          () => [ship.id, "surface"] as [string, string],
        ),
      ),
      CONTENT,
    );
    const last = many.slots.get(SURFACE_GRID.ship.cols + 1)!;
    expect(last.y + last.h).toBe(GROUND_Y - last.h);
  });
  it("digFace sits at the frontier", () => {
    const lay = layoutWorld(withMachines([], 100), CONTENT);
    expect(lay.frontierY).toBe(depthToY(100, CONTENT));
    expect(lay.digFace.w).toBe(192);
    expect(lay.digFace.h).toBe(96);
    expect(lay.digFace.y + lay.digFace.h).toBe(lay.frontierY);
    expect(lay.digFace.x + lay.digFace.w / 2).toBe(lay.shaftX);
  });
  it("open-ended last layer: finite exact inverse, frontier and height keep advancing", () => {
    const top = SURFACE_H + (CONTENT.layers.length - 1) * LAYER_H;
    for (const d of [1200, 1500, 5000]) {
      const y = depthToY(d, CONTENT);
      expect(Number.isFinite(y)).toBe(true);
      expect(yToDepth(y, CONTENT)).toBeCloseTo(d, 6);
    }
    expect(depthToY(1200, CONTENT)).toBe(top);
    expect(depthToY(1600, CONTENT)).toBe(top + LAYER_H);
    expect(yToDepth(top + 96, CONTENT)).toBeCloseTo(1300, 6);
    expect(yToDepth(top, CONTENT)).toBe(1200);
    expect(yToDepth(-50, CONTENT)).toBe(0);
    const a = layoutWorld(withMachines([], 1300), CONTENT);
    const b = layoutWorld(withMachines([], 5000), CONTENT);
    expect(b.digFace.y).toBeGreaterThan(a.digFace.y);
    expect(a.digFace.y).toBeGreaterThanOrEqual(top);
    expect(b.height).toBeGreaterThan(a.height);
    expect(b.height).toBe(b.frontierY + LAYER_H);
    expect(layoutWorld(withMachines([], 0), CONTENT).height).toBe(top + LAYER_H);
  });
  it("fits the 1280px desktop map area (left of the shop) at zoom 1, on the tile grid", () => {
    // 1280 − ショップ 300 − 余白 16×2 − 拡大縮小の列 44 − 余白 = 約 900px
    expect(WORLD_W).toBeLessThanOrEqual(900);
    expect(WORLD_W % TILE).toBe(0);
  });
  it("lays the layer zones out left to right in flow order, inside the world", () => {
    expect([...LAYER_STAGES]).toEqual(["mine", "transport", "smelt", "power"]);
    let prev = -Infinity;
    for (const st of LAYER_STAGES) {
      const z = ZONES[st];
      expect(z.x0).toBeGreaterThan(prev);
      expect(z.x1 - z.x0).toBe(z.cols * SLOT);
      prev = z.x1;
    }
    expect(ZONES.power.x1).toBeLessThanOrEqual(WORLD_W - 16);
    // 最前線の岩（縦穴の真下）は採掘の区画より左
    const lay = layoutWorld(withMachines([], 100), CONTENT);
    expect(lay.digFace.x + lay.digFace.w).toBeLessThan(ZONES.mine.x0);
    // 層の機械のグリッドは層の中に収まる
    const L = CONTENT.layers[0]!.id;
    const full = layoutWorld(
      withMachines(Array.from({ length: 12 }, () => ["drill", L] as [string, string])),
      CONTENT,
    );
    const layer = full.layers[0]!.rect;
    for (const r of full.slots.values()) {
      expect(r.y + r.h).toBeLessThanOrEqual(layer.y + layer.h);
      expect(r.x + r.w).toBeLessThanOrEqual(ZONES.mine.x1);
    }
  });
  it("finds the machine under a world point", () => {
    const L = CONTENT.layers[0]!.id;
    const s = withMachines([
      ["drill", L],
      ["belt", L],
    ]);
    const lay = layoutWorld(s, CONTENT);
    const r = lay.slots.get(2)!;
    expect(machineAt(lay, s, { x: r.x + r.w / 2, y: r.y + r.h / 2 })).toMatchObject({
      id: 2,
      type: "belt",
      layer: L,
    });
    expect(machineAt(lay, s, { x: r.x, y: r.y })?.id).toBe(2);
    expect(machineAt(lay, s, { x: r.x + r.w, y: r.y + r.h })).toBeNull();
    expect(machineAt(lay, s, { x: -10, y: -10 })).toBeNull();
    // 並べきれず「×N」にまとめた機械は、スロットが無いので当たらない
    const many = withMachines(Array.from({ length: 14 }, () => ["drill", L] as [string, string]));
    const ml = layoutWorld(many, CONTENT);
    for (const r of ml.slots.values()) {
      const hit = machineAt(ml, many, { x: r.x + 1, y: r.y + 1 });
      expect(hit && ml.slots.has(hit.id)).toBe(true);
    }
  });
  it("marks unreached layers locked", () => {
    const lay = layoutWorld(withMachines([], 60), CONTENT);
    expect(lay.layers[0]!.unlocked).toBe(true);
    expect(lay.layers[1]!.unlocked).toBe(true);
    expect(lay.layers[2]!.unlocked).toBe(false);
    expect(lay.height).toBe(SURFACE_H + CONTENT.layers.length * LAYER_H);
  });
});

describe("world layout: merged machines", () => {
  it("a merge draws one machine where its ten were, and fewer machines in all", () => {
    const s = newGame(0);
    s.money = 1e12;
    buyMachines(s, CONTENT, "belt", "topsoil", 14);
    const before = layoutWorld(s, CONTENT);
    const first = before.slots.get(s.machines[0]!.id)!;
    const cap = ZONES.transport.cols * ROWS;
    expect(before.slots.size).toBe(Math.min(14, cap));
    expect(mergeMachines(s, CONTENT, "belt", "topsoil", 2, 1)).toBe(1);
    const after = layoutWorld(s, CONTENT);
    expect(after.slots.size).toBe(5);
    const merged = s.machines.find((m) => m.tier === 2)!;
    expect(after.slots.get(merged.id)).toEqual(first);
    expect(machineAt(after, s, { x: first.x + 4, y: first.y + 4 })).toBe(merged);
  });
});

describe("world layout: ore processing (I1)", () => {
  it("process machines share the smelt zone and material machines the power zone", () => {
    const s = withMachines(
      [
        ["smelter", "lake"],
        ["crusher", "lake"],
        ["gen-hydro", "lake"],
        ["pump", "lake"],
        ["washer", "lake"],
      ],
      600,
    );
    const lay = layoutWorld(s, CONTENT);
    const inZone = (id: number, z: { x0: number; x1: number }) => {
      const r = lay.slots.get(id)!;
      return r.x >= z.x0 && r.x + r.w <= z.x1;
    };
    expect(inZone(1, ZONES.smelt)).toBe(true);
    expect(inZone(2, ZONES.smelt)).toBe(true);
    expect(inZone(5, ZONES.smelt)).toBe(true);
    expect(inZone(3, ZONES.power)).toBe(true);
    expect(inZone(4, ZONES.power)).toBe(true);
    // 同じグリッドの別の場所（重ならない）
    const rects = [...lay.slots.values()].map((r) => `${r.x},${r.y}`);
    expect(new Set(rects).size).toBe(5);
    expect(
      machineAt(lay, s, { x: lay.slots.get(2)!.x + 4, y: lay.slots.get(2)!.y + 4 })?.type,
    ).toBe("crusher");
  });
});

describe("belt reach per layer (Ruling AY 5)", () => {
  it("none without line machines, transport without smelters, smelt with smelters or process machines", () => {
    const s = newGame(0);
    s.depth = 400;
    const add = (type: string, layer: string) =>
      s.machines.push({ id: s.nextMachineId++, type, layer, slot: s.machines.length });
    expect(beltReach(s, CONTENT, "topsoil")).toBe("none");
    add("gen-coal", "topsoil");
    expect(beltReach(s, CONTENT, "topsoil")).toBe("none");
    add("drill", "topsoil");
    expect(beltReach(s, CONTENT, "topsoil")).toBe("transport");
    add("smelter", "topsoil");
    expect(beltReach(s, CONTENT, "topsoil")).toBe("smelt");
    add("belt", "bedrock");
    add("crusher", "bedrock");
    expect(beltReach(s, CONTENT, "bedrock")).toBe("smelt");
    const layout = layoutWorld(s, CONTENT);
    expect(layout.layers.map((l) => l.reach).slice(0, 3)).toEqual(["smelt", "smelt", "none"]);
  });
  it("is worked out when the machines change, not on every depth change", () => {
    const s = newGame(0);
    s.money = 1e12;
    s.depth = 400;
    buyMachines(s, CONTENT, "drill", "topsoil", 1);
    const reach = machinePlacement(s, CONTENT).reach;
    expect(reach.get("topsoil")).toBe("transport");
    s.depth = 450;
    expect(layoutWorld(s, CONTENT).layers[0]!.reach).toBe("transport");
    expect(machinePlacement(s, CONTENT).reach).toBe(reach);
    buyMachines(s, CONTENT, "smelter", "topsoil", 1);
    const next = machinePlacement(s, CONTENT).reach;
    expect(next).not.toBe(reach);
    expect(next.get("topsoil")).toBe("smelt");
    expect(layoutWorld(s, CONTENT).layers[0]!.reach).toBe("smelt");
  });
});

describe("LiveLayout", () => {
  it("深さか機械か状態が変わったときだけ計算し直す", () => {
    const game = { state: newGame(0) };
    game.state.money = 1e12;
    const live = new LiveLayout(game, CONTENT);
    const first = live.current;
    expect(first).toEqual(layoutWorld(game.state, CONTENT));
    game.state.money = 5;
    expect(live.refresh()).toBe(first);
    game.state.depth += 10;
    const deeper = live.refresh();
    expect(deeper.frontierY).toBeGreaterThan(first.frontierY);
    expect(live.refresh()).toBe(deeper);
    game.state.money = 1e12;
    buyMachines(game.state, CONTENT, "drill", "topsoil", 1);
    // refresh を呼ぶまでは、いま画面に出ているもののまま
    expect(live.current).toBe(deeper);
    const bought = live.refresh();
    expect(bought.slots.size).toBe(deeper.slots.size + 1);
    // 同じ深さ・同じ機械の数でも、別の状態なら計算し直す
    game.state = structuredClone(game.state);
    expect(live.refresh()).not.toBe(bought);
    expect(live.current).toEqual(bought);
  });
});
