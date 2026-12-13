import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { Game } from "../core/game";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { buildView } from "./hud.svelte";
import { machineInfo } from "./machine-info";

// 鉱石処理（I1・Ruling AV）の見え方：研究の前は何も見せない。研究のあとは店の行・処理の一行・説明カード。

const PROCESS_IDS = [
  "crusher",
  "washer",
  "chem-plant",
  "crystallizer",
  "pump",
  "extractor",
  "catalyst-rig",
];

function state(edit?: (s: GameState) => void): GameState {
  const s = newGame(0);
  s.cat.mood = 0;
  s.fever.nextSpawnAt = 1e15;
  s.guide.hidden = true;
  s.depth = 60;
  s.money = 1e30;
  edit?.(s);
  return s;
}
const game = (s: GameState) => new Game({ content: CONTENT, state: s, rng: () => 0.5 });

/** 2回目の工場：研究を持っていて、岩盤のライン（20/秒、鉱石のまま売る）と発電機がある。 */
function lab(depth = 60): Game {
  const g = game(
    state((s) => {
      s.depth = depth;
      s.stats.relocations = 1;
      s.blueprints.upgrades = ["bp-ore-lab"];
    }),
  );
  expect(g.buyMachines("drill", "bedrock", 20)).toBe(20);
  expect(g.buyMachines("belt", "bedrock", 10)).toBe(10);
  expect(g.buyMachines("ship-depot", "surface", 10)).toBe(10);
  expect(g.buyMachines("gen-coal", "bedrock", 50)).toBe(50);
  return g;
}

describe("ore processing is invisible before its blueprint upgrade", () => {
  it("a first run deep in the ruins: no rows, no ？？？, no line, no upgrade", () => {
    const s = state((x) => {
      x.depth = 1300;
      x.blueprints.unspent = 100;
    });
    const v = buildView(game(s));
    const ids = (rows: { id: string }[]) => rows.map((r) => r.id);
    for (const id of PROCESS_IDS) {
      expect(ids(v.machines)).not.toContain(id);
      expect(ids(v.machinesLocked)).not.toContain(id);
    }
    expect(v.processLine).toBeNull();
    expect(ids(v.bpUpgrades)).not.toContain("bp-ore-lab");
    expect(ids(v.bpUpgradesLocked)).not.toContain("bp-ore-lab"); // 「実績」タブにも出さず、数にも入れない
    const ach = buildView(game(s), null, 1, "achievements").achievements;
    expect(ids(ach.rows)).not.toContain("process-1");
    expect(ids(ach.rows)).not.toContain("process-5");
    // 工場都市の実績（Ruling AW）も2周目まで出さない
    const firstRun = CONTENT.achievements.filter(
      (a) => !a.id.startsWith("process-") && !a.id.startsWith("city-"),
    ).length;
    expect(ach.total).toBe(firstRun);
    expect(ach.header).toContain(`/${firstRun}・`);
    expect(JSON.stringify(ach)).not.toMatch(/処理はじめ|純度100%|鉱石処理/);
  });
  it("the processing achievements are listed once the lab is owned, or once earned", () => {
    // 工場都市の実績（Ruling AW）は2周目まで出さない（このセーブは1周目）
    const all = CONTENT.achievements.filter((a) => !a.id.startsWith("city-")).length;
    const lab = state((x) => (x.blueprints.upgrades = ["bp-ore-lab"]));
    const v = buildView(game(lab), null, 1, "achievements").achievements;
    expect(v.total).toBe(all);
    expect(v.rows.find((r) => r.id === "process-1")).toMatchObject({
      name: "処理はじめ",
      desc: "鉱石処理の機械を置く。",
      done: false,
    });
    // 取った実績は、研究の無いセーブでも一覧に残る（数にも入る）
    const earned = state((x) => (x.achievements = ["process-1"]));
    const w = buildView(game(earned), null, 1, "achievements").achievements;
    expect(w.total).toBe(all - 1);
    expect(w.done).toBe(1);
    expect(w.rows.map((r) => r.id)).toContain("process-1");
    expect(w.rows.map((r) => r.id)).not.toContain("process-5");
  });
  it("after the first relocation, 鉱石処理の研究 is listed in the 転生 tab", () => {
    const s = state((x) => {
      x.stats.relocations = 1;
      x.blueprints.unspent = 25;
    });
    const row = buildView(game(s), null, 1, "prestige").bpUpgrades.find(
      (r) => r.id === "bp-ore-lab",
    )!;
    expect(row).toMatchObject({
      name: "鉱石処理の研究",
      desc: "精錬の前に鉱石を処理する機械が使えるようになる。処理した分だけ品物の値段が上がる。",
      costText: "20 枚",
      affordable: true,
    });
    // 研究を持っても、まだ着いていない層の材料の機械は「？？？」（深さを待つもの）として見える
    s.blueprints.upgrades = ["bp-ore-lab"];
    const v = buildView(game(s), "bedrock", 1, "machines");
    expect(v.machines.map((r) => r.id)).toEqual(
      expect.arrayContaining(["crusher", "washer", "chem-plant", "crystallizer"]),
    );
    expect(v.machines.map((r) => r.id)).not.toContain("pump");
  });
});

describe("ore processing in the shop and the machine card", () => {
  it("the 処理 line follows the chosen layer: ×1.0, then ×2.0 with enough crushers", () => {
    const g = lab();
    expect(buildView(g, "bedrock", 1, "machines").processLine).toEqual({
      layer: "bedrock",
      text: "処理：値段 ×1.0",
      short: [],
    });
    const crusher = buildView(g, "bedrock", 1, "machines").machines.find(
      (r) => r.id === "crusher",
    )!;
    expect(crusher.effect).toMatchObject({ tone: "up" });
    expect(crusher.effect!.text).toMatch(/^買うと \+[\d.,万億兆]+\/秒$/);
    expect(g.buyMachines("crusher", "bedrock", 5)).toBe(5);
    expect(buildView(g, "bedrock", 1, "machines").processLine!.text).toBe("処理：値段 ×2.0");
    expect(buildView(g, "topsoil", 1, "machines").processLine!.text).toBe("処理：値段 ×1.0");
    expect(buildView(g, "bedrock", 1, "effects").processLine).toBeNull();
  });
  it("washers without water: the line says what is short, the row says why it adds nothing", () => {
    const g = lab(600);
    g.buyMachines("crusher", "bedrock", 5);
    g.buyMachines("washer", "bedrock", 2);
    const v = buildView(g, "bedrock", 1, "machines");
    expect(v.processLine).toEqual({
      layer: "bedrock",
      text: "処理：値段 ×2.0",
      short: ["洗浄機：水が足りず 0%"],
    });
    expect(v.machines.find((r) => r.id === "washer")!.effect).toEqual({
      text: "水が足りない",
      tone: "flat",
    });
    const card = machineInfo(g.state, CONTENT, { type: "washer", layer: "bedrock" })!;
    expect(card.stage).toBe("工程：処理");
    expect(card.lines).toContainEqual({ text: "処理能力 6.00/秒・実際 0/秒" });
    expect(card.lines).toContainEqual({ text: "洗浄機：水が足りず 0%", tone: "warn" });
    // ポンプ 1台：水 3/秒 → 6 のうち半分
    expect(g.buyMachines("pump", "lake", 1)).toBe(1);
    expect(buildView(g, "bedrock", 1, "machines").processLine).toEqual({
      layer: "bedrock",
      text: "処理：値段 ×2.1",
      short: ["洗浄機：水が足りず 50%"],
    });
    const pump = machineInfo(g.state, CONTENT, { type: "pump", layer: "lake" })!;
    expect(pump.stage).toBe("工程：材料");
    expect(pump.lines).toContainEqual({ text: "作る量 3.00/秒・使う量 3.00/秒（全層の合計）" });
    expect(pump.lines).toContainEqual({ text: "地底湖専用（地底湖の水を使う）" });
    // 水が余れば、ポンプを足しても「水は足りている」
    g.buyMachines("pump", "lake", 3);
    const row = buildView(g, "lake", 1, "machines").machines.find((r) => r.id === "pump")!;
    expect(row.effect).toEqual({ text: "水は足りている", tone: "flat" });
  });
});

describe("ore processing: why a purchase adds nothing", () => {
  const effect = (g: Game, layer: string, id: string) =>
    buildView(g, layer, 1, "machines").machines.find((r) => r.id === id)!.effect;
  it("names the cause upstream: a missing earlier stage, or no ore yet", () => {
    const g = lab(600);
    // 粉砕機が無い：洗浄機を足しても、前の段が足りない
    g.buyMachines("pump", "lake", 5);
    expect(effect(g, "bedrock", "washer")).toEqual({
      text: "前の段の粉砕機が足りない",
      tone: "flat",
    });
    // 粉砕機が 20 のうち 4 だけ、洗浄機がもう 4 を洗っている：足しても、前の段（粉砕機）が足りない
    g.buyMachine("crusher", "bedrock");
    g.buyMachines("washer", "bedrock", 2);
    expect(effect(g, "bedrock", "washer")).toEqual({
      text: "前の段の粉砕機が足りない",
      tone: "flat",
    });
    // 自分の段の材料が足りないなら、そちらが先（薬品はまだ作れない）
    expect(effect(g, "bedrock", "chem-plant")).toEqual({ text: "薬品が足りない", tone: "flat" });
    // 鉱石が流れていない層（機械は粉砕機と発電機だけ）：ラインのわけ
    g.buyMachines("gen-coal", "iron", 5);
    expect(effect(g, "iron", "crusher")).toEqual({
      text: "いまは採掘がボトルネック",
      tone: "flat",
    });
    // 全部を砕いている：処理は足りている
    g.buyMachines("crusher", "bedrock", 4);
    expect(effect(g, "bedrock", "crusher")).toEqual({ text: "処理は足りている", tone: "flat" });
  });
});

describe("ore processing: locked previews", () => {
  it("after the lab, a producer waiting for its layer shows only the depth (the owned upgrade is not listed)", () => {
    const g = game(
      state((x) => {
        x.depth = 450;
        x.blueprints.upgrades = ["bp-ore-lab"];
        // 台数で開く機械（高速ドリル・重掘削機）は開けておく：深さで待つものだけが「？？？」に並ぶ
        for (const [type, layer] of [
          ["drill", "topsoil"],
          ["digger", "frontier"],
        ] as const)
          for (let i = 0; i < 5; i++)
            x.machines.push({ id: x.nextMachineId++, type, layer, slot: i });
      }),
    );
    const locked = buildView(g, "bedrock", 1, "machines").machinesLocked;
    expect(locked.find((r) => r.id === "pump")?.text).toBe("？？？　深さ 500 m で解放");
    for (const r of locked) expect(r.text).not.toContain("鉱石処理の研究");
  });
  it("a relocation condition is written out when it is shown", () => {
    const c = {
      ...CONTENT,
      blueprintUpgrades: [
        ...CONTENT.blueprintUpgrades,
        {
          id: "bp-test",
          nameKey: "bp.bp-test.name",
          descKey: "bp.bp-test.desc",
          cost: 1,
          unlock: { relocations: 2 },
          effects: [],
        },
      ],
    };
    const g = new Game({ content: c, state: state(), rng: () => 0.5 });
    const v = buildView(g, null, 1, "prestige");
    expect(v.bpUpgradesLocked.find((r) => r.id === "bp-test")?.text).toBe("？？？　移転2回 で解放");
  });
});
