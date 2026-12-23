import { describe, it, expect } from "vite-plus/test";
import { CAT_COATS, CAT_COLLARS } from "./house";
import { CONTENT } from "./index";
import { ja, t } from "./strings";
import type { Unlock } from "./types";

const c = CONTENT;
const unique = (ids: string[]) => new Set(ids).size === ids.length;
const machineIds = new Set(c.machines.map((m) => m.id));
const bpIds = new Set(c.blueprintUpgrades.map((b) => b.id));

describe("content integrity", () => {
  it("ids are unique per collection", () => {
    for (const list of [
      c.layers,
      c.machines,
      c.upgrades,
      c.catUpgrades,
      c.blueprintUpgrades,
      c.achievements,
    ]) {
      expect(unique(list.map((x) => x.id))).toBe(true);
    }
  });
  it("collection sizes match the brief", () => {
    expect(c.layers).toHaveLength(7);
    // 2周目からの高価な強化（Ruling AX：熟練 I..V ×4工程と工場の改革 I..V、どれも hidden）は
    // はじめての遊びの一覧ではないので、この数（最初の取り決め）には入れない
    const firstRun = c.upgrades.filter((u) => !u.unlock.hidden);
    expect(firstRun.length).toBeGreaterThanOrEqual(30);
    expect(firstRun.length).toBeLessThanOrEqual(45);
    expect(c.upgrades.length - firstRun.length).toBe(25);
    expect(c.catUpgrades.length).toBeGreaterThanOrEqual(8);
    expect(c.catUpgrades.length).toBeLessThanOrEqual(12);
    expect(c.blueprintUpgrades.length).toBeGreaterThanOrEqual(8);
    expect(c.blueprintUpgrades.length).toBeLessThanOrEqual(12);
    expect(c.achievements.length).toBeGreaterThanOrEqual(28);
  });
  it("layers are contiguous from 0 and last is Infinity", () => {
    expect(c.layers[0]?.startDepth).toBe(0);
    c.layers.slice(0, -1).forEach((l, i) => expect(l.endDepth).toBe(c.layers[i + 1]?.startDepth));
    expect(c.layers.at(-1)?.endDepth).toBe(Infinity);
  });
  it("deeper layers: ore worth x6-x9, machines cost more than that, rock is harder", () => {
    expect(c.layers[0]?.costMul).toBe(1);
    for (let i = 1; i < c.layers.length; i++) {
      const prev = c.layers[i - 1]!;
      const cur = c.layers[i]!;
      const value = cur.oreValue / prev.oreValue;
      expect(value).toBeGreaterThanOrEqual(6);
      expect(value).toBeLessThanOrEqual(9);
      expect(cur.ingotValue).toBe(cur.oreValue * 3);
      // 置き場の値段の伸びが売値の伸びより大きい（深い層の機械ほど元を取るのに時間がかかる）
      expect(cur.costMul / prev.costMul).toBeGreaterThan(value);
      expect(cur.hardness).toBeGreaterThan(prev.hardness);
    }
  });
  it("a part needs only parts listed before it (core/craft follows sub down until there is none)", () => {
    c.parts.forEach((p, i) => {
      const before = c.parts.slice(0, i).map((x) => x.id);
      if (p.sub) expect(before, p.id).toContain(p.sub.part);
    });
  });
  it("every nameKey/descKey/oreKey exists in ja", () => {
    const keys: string[] = [];
    for (const l of c.layers) keys.push(l.nameKey, l.oreKey);
    for (const list of [
      c.machines,
      c.upgrades,
      c.catUpgrades,
      c.blueprintUpgrades,
      c.achievements,
      c.parts,
      c.partUpgrades,
    ]) {
      for (const x of list) keys.push(x.nameKey, x.descKey);
    }
    for (const x of c.seasons) keys.push(x.nameKey);
    for (const k of keys) expect(ja[k], k).toBeTruthy();
  });
  it("every text the screens look up by id (furniture, city, looks, season ores) exists in ja", () => {
    const keys = [
      ...c.furniture.flatMap((f) => [`furniture.${f.id}.name`, `furniture.${f.id}.desc`]),
      ...c.city.flatMap((_, i) => [`city.${i + 1}.name`, `city.${i + 1}.desc`]),
      ...CAT_COATS.map((x) => `coat.${x.id}`),
      ...CAT_COLLARS.map((x) => `collar.${x.id}`),
      ...c.seasons.flatMap((x) => x.ores.map((id) => `seasonOre.${id}`)),
    ];
    for (const k of keys) expect(ja[k], k).toBeTruthy();
  });
  it("every effect machine id refers to a machine", () => {
    for (const list of [c.upgrades, c.catUpgrades, c.blueprintUpgrades]) {
      for (const u of list) {
        for (const e of u.effects) {
          if (e.target.kind === "machine") expect(machineIds.has(e.target.id), u.id).toBe(true);
        }
      }
    }
  });
  it("every unlock.machine.id and unlock.blueprintUpgrade exists", () => {
    const unlocks: Unlock[] = [
      ...c.machines.map((m) => m.unlock),
      ...c.upgrades.map((u) => u.unlock),
      ...[...c.catUpgrades, ...c.blueprintUpgrades].flatMap((u) => (u.unlock ? [u.unlock] : [])),
    ];
    for (const u of unlocks) {
      if (u.machine) expect(machineIds.has(u.machine.id)).toBe(true);
      if (u.blueprintUpgrade) expect(bpIds.has(u.blueprintUpgrade)).toBe(true);
    }
  });
  it("topsoil has a mine, a transport and a ship machine unlocked at depth 0", () => {
    for (const stage of ["mine", "transport", "ship"] as const) {
      expect(
        c.machines.some((m) => m.stage === stage && m.unlock.depth === 0 && !m.unlock.machine),
      ).toBe(true);
    }
  });
  it("no machine unlocked at depth < 50 uses power (in a first run: blueprint machines come later)", () => {
    for (const m of c.machines) {
      if (m.unlock.blueprintUpgrade !== undefined) continue;
      if ((m.unlock.depth ?? 0) < 50) expect(m.powerUse, m.id).toBe(0);
    }
  });
  it("smelter and a generator first appear in bedrock", () => {
    expect(c.machines.find((m) => m.id === "smelter")?.unlock.depth).toBe(50);
    expect(c.machines.find((m) => m.id === "gen-coal")?.unlock.depth).toBe(50);
  });
  it("has an auto feeder machine with stage cat", () => {
    const f = c.machines.find((m) => m.id === "auto-feeder");
    expect(f?.stage).toBe("cat");
    expect(f?.placement).toBe("surface");
  });
  it("placements follow stages", () => {
    const want = {
      mine: "layer",
      transport: "layer",
      smelt: "layer",
      power: "layer",
      ship: "surface",
      cat: "surface",
      dig: "frontier",
      process: "layer",
      material: "layer",
    };
    for (const m of c.machines) expect(m.placement, m.id).toBe(want[m.stage]);
  });
  it("machines bound to a layer: hydro → lake, geothermal → magma, ancient → ruins", () => {
    const home = Object.fromEntries(
      c.machines.filter((m) => m.homeLayer !== undefined).map((m) => [m.id, m.homeLayer]),
    );
    expect(home).toEqual({
      "gen-hydro": "lake",
      "gen-geo": "magma",
      "ancient-machine": "ruins",
      pump: "lake",
      extractor: "magma",
      "catalyst-rig": "ruins",
    });
    for (const m of c.machines) {
      if (m.homeLayer === undefined) continue;
      expect(m.placement, m.id).toBe("layer");
      const layer = c.layers.find((l) => l.id === m.homeLayer);
      expect(layer, m.id).toBeDefined();
      // 解放された時には、置ける層も開いている
      expect(m.unlock.depth ?? 0, m.id).toBeGreaterThanOrEqual(layer!.startDepth);
      expect(ja[`machine.${m.id}.home`], m.id).toBeTruthy();
    }
  });
  it("machine numbers are sane and sprites come from the art list", () => {
    const sprites = [
      "hq",
      "cat-house",
      "ship-depot",
      "drill",
      "drill-fast",
      "digger",
      "belt",
      "cart",
      "smelter",
      "blast-furnace",
      "sorter",
      "elevator",
      "gen-coal",
      "gen-hydro",
      "gen-geo",
      "auto-feeder",
      "ancient-machine",
      "crusher",
      "washer",
      "chem-plant",
      "crystallizer",
      "pump",
      "extractor",
      "catalyst-rig",
    ];
    for (const m of c.machines) {
      expect(m.costGrowth).toBe(1.15);
      expect(m.baseCost).toBeGreaterThan(0);
      expect(m.output).toBeGreaterThan(0);
      expect(sprites).toContain(m.sprite);
    }
  });
  it("achievement checks are callable on a minimal state", () => {
    const s = {
      depth: 0,
      earnedAllTime: 0,
      oreMinedAllTime: 0,
      machines: [],
      upgrades: [],
      cat: { upgrades: [], lastFedAt: 0 },
      blueprints: { total: 0, upgrades: [] },
      stats: { clicks: 0, relocations: 0, feversClaimed: 0, playMs: 0 },
      fever: { active: [], specials: [] },
      layerSettings: {},
      worms: { popped: 0, goldenPopped: 0, list: [] },
      seasons: { found: [], progress: 0 },
      craft: { level: 0, make: [], stock: {}, upgrades: [] },
      city: { built: 0, poured: 0, clearedAtPlayMs: null, bestClearMs: null },
    } as never;
    for (const a of c.achievements) expect(a.check(s, c), a.id).toBe(false);
  });
});

describe("t()", () => {
  it("replaces {vars} and falls back to the key", () => {
    expect(t("missing.key")).toBe("missing.key");
    expect(t("ui.nextLayer", { name: "岩盤", time: "5分" })).toBe("岩盤まで あと5分");
    expect(t("ui.nextLayer", { name: "岩盤" })).toBe("岩盤まで あと{time}");
    expect(t("ui.nextLayer")).toBe("{name}まで あと{time}");
  });
});
