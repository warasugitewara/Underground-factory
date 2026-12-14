import { describe, it, expect } from "vite-plus/test";
import { CONTENT, t } from "../content";
import { formatJa } from "../core/numbers";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { machineNow } from "../core/live";
import { ratesFor } from "../core/rates";
import { machineInfo, placeCard } from "./machine-info";
import { setRateUnit } from "./rate-unit";
import { digRate } from "./shop-rows";

const out = (id: string) => CONTENT.machines.find((m) => m.id === id)!.output;
const powerUse = (id: string) => CONTENT.machines.find((m) => m.id === id)!.powerUse;
const SECOND = CONTENT.layers[1]!;

function game(depth = 0): GameState {
  const s = newGame(0);
  s.cat.mood = 0; // 猫ボーナスで倍率が変わらないように
  s.depth = depth;
  return s;
}
function add(s: GameState, type: string, layer: string, n: number) {
  for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
}
const texts = (v: ReturnType<typeof machineInfo>) => v!.lines.map((l) => l.text);

describe("machineInfo", () => {
  it("includes the layer's settings: power use and output multipliers from overclock and modules", () => {
    const s = game(60);
    add(s, "drill", "bedrock", 4);
    add(s, "smelter", "bedrock", 5);
    add(s, "gen-coal", "bedrock", 10);
    const each = powerUse("smelter");
    const plain = texts(machineInfo(s, CONTENT, { type: "smelter", layer: "bedrock" }));
    expect(plain).toContain(
      t("info.power.use", { total: formatJa(each * 5), each: formatJa(each) }),
    );
    expect(plain.some((x) => x.startsWith("層の設定"))).toBe(false);
    s.layerSettings = { bedrock: { overclock: true, slots: 1, modules: ["speed"] } };
    const smelter = texts(machineInfo(s, CONTENT, { type: "smelter", layer: "bedrock" }));
    expect(smelter).toContain("層の設定：オーバークロック・速度");
    // 1台 2 × 5（オーバークロック）× 1.6（速度）= 16、5台で 80
    expect(smelter).toContain(t("info.power.use", { total: formatJa(80), each: formatJa(16) }));
    // 1.25（オーバークロック）× 1.25（速度）
    const sm = machineInfo(s, CONTENT, { type: "smelter", layer: "bedrock" })!;
    expect(sm.breakdown).toEqual(["層の設定 ×1.56"]);
    expect(sm.total).toBe("合計 ×1.56");
    s.layerSettings = { bedrock: { overclock: true, slots: 1, modules: ["prod"] } };
    const drill = texts(machineInfo(s, CONTENT, { type: "drill", layer: "bedrock" }));
    expect(drill).toContain("層の設定：オーバークロック・生産性");
    expect(drill).toContain("電力は使わない");
    // 電動でないのでオーバークロックは効かない：速さ ×0.9、品物の値段 ×1.15
    expect(machineInfo(s, CONTENT, { type: "drill", layer: "bedrock" })!.breakdown).toEqual([
      "層の設定 ×1.03",
    ]);
    // 発電機には効かない
    const gen = texts(machineInfo(s, CONTENT, { type: "gen-coal", layer: "bedrock" }));
    expect(gen.some((x) => x.startsWith("層の設定"))).toBe(false);
    const g = machineInfo(s, CONTENT, { type: "gen-coal", layer: "bedrock" })!;
    expect(g.breakdown).toEqual([]);
    expect(g.total).toBe("合計 ×1");
  });

  it("names the machine, its layer, its stage in the line and what it acts on", () => {
    const s = game();
    add(s, "drill", "topsoil", 3);
    add(s, "belt", "topsoil", 2);
    const v = machineInfo(s, CONTENT, { type: "drill", layer: "topsoil" })!;
    expect(v.name).toBe("採掘ドリル");
    expect(v.desc).toBe(t("machine.drill.desc"));
    expect(v.place).toBe("表土");
    expect(v.stage).toBe("工程：採掘");
    expect(v.role).toBe("この層の鉱石を掘る → 運搬へ");
    expect(v.count).toBe("この層に 3台");
    const moved = Math.min(3 * out("drill"), 2 * out("belt"));
    expect(texts(v)).toContain(
      t("info.flow", { cap: formatJa(3 * out("drill")), flow: formatJa(0) }), // 出荷所がまだ無い
    );
    add(s, "ship-depot", "surface", 10);
    expect(texts(machineInfo(s, CONTENT, { type: "drill", layer: "topsoil" }))).toContain(
      `処理能力 ${formatJa(3 * out("drill"))}/秒・実際 ${formatJa(moved)}/秒`,
    );
    expect(texts(v)).toContain("電力は使わない");
    expect(v.breakdown).toEqual([]);
    expect(v.total).toBe("合計 ×1");
    expect(v.live).toBe("いま 0/秒");
  });

  it("each kind of machine says what it acts on", () => {
    const s = game(SECOND.startDepth + 1);
    const cases: Array<[string, string, string, string]> = [
      ["belt", "topsoil", "鉱石を精錬所へ運ぶ → 精錬へ", "表土"],
      ["smelter", SECOND.id, "鉱石をインゴットにする → 出荷へ", t(SECOND.nameKey)],
      ["ship-depot", "surface", "地上から出荷してお金にする", "地上"],
      ["digger", "frontier", "最前線を掘り進める（深さ）", "最前線"],
      ["gen-coal", SECOND.id, "電力を作る（工場全体で使う）", t(SECOND.nameKey)],
    ];
    for (const [type, layer] of cases) add(s, type, layer, 2);
    for (const [type, layer, role, place] of cases) {
      const v = machineInfo(s, CONTENT, { type, layer })!;
      expect(v.role, type).toBe(role);
      expect(v.place, type).toBe(place);
    }
    expect(machineInfo(s, CONTENT, { type: "ship-depot", layer: "surface" })!.count).toBe(
      "地上に 2台",
    );
    expect(machineInfo(s, CONTENT, { type: "digger", layer: "frontier" })!.count).toBe(
      "最前線に 2台",
    );
  });

  it("a digger's 「いま」 and 掘る速さ use the one dig-rate formatter and follow /秒 ⇄ /時", () => {
    const s = game(SECOND.startDepth + 1);
    add(s, "digger", "frontier", 3);
    const now = machineNow(s, CONTENT, "digger", "frontier", ratesFor(s, CONTENT))!;
    expect(now).toBeGreaterThan(0);
    expect(now).toBeLessThan(0.01); // formatJa なら「0.00」になる小ささ
    const v = machineInfo(s, CONTENT, { type: "digger", layer: "frontier" })!;
    expect(v.live).toBe(`いま ${digRate(now, "sec")}`);
    expect(v.live).toMatch(/^いま [1-9][\d.]*mm\/秒$|^いま 0\.0*[1-9]\d{2}mm\/秒$/);
    expect(texts(v).some((x) => x.includes(digRate(now, "sec")))).toBe(true);
    setRateUnit("hour");
    try {
      const h = machineInfo(s, CONTENT, { type: "digger", layer: "frontier" })!;
      expect(h.live).toBe(`いま ${digRate(now, "hour")}`);
      expect(h.live).toMatch(/\/時$/);
    } finally {
      setRateUnit("sec");
    }
  });

  it("reports power use, generation and shortage", () => {
    const s = game(SECOND.startDepth + 1);
    add(s, "smelter", "topsoil", 2);
    const short = machineInfo(s, CONTENT, { type: "smelter", layer: "topsoil" })!;
    expect(texts(short)).toContain(
      t("info.power.use", {
        total: formatJa(2 * powerUse("smelter")),
        each: formatJa(powerUse("smelter")),
      }),
    );
    expect(short.lines.find((l) => l.text === "電力不足で効率 0%")?.tone).toBe("warn");
    add(s, "gen-coal", "topsoil", 1);
    const gen = machineInfo(s, CONTENT, { type: "gen-coal", layer: "topsoil" })!;
    expect(texts(gen)).toContain(
      t("info.power.gen", {
        gen: formatJa(out("gen-coal")),
        use: formatJa(2 * powerUse("smelter")),
      }),
    );
  });

  it("shows the effect multiplier that applies to this machine", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    s.machineLevels.drill = 50; // +50%
    const v = machineInfo(s, CONTENT, { type: "drill", layer: "topsoil" })!;
    expect(v.breakdown).toEqual(["レベル ×1.5"]);
    expect(v.total).toBe("合計 ×1.5");
  });

  it("lists the multiplier parts in order, with the total and what runs now", () => {
    const s = game(60);
    s.now = 1000;
    s.upgrades.push("drill-1");
    s.machineLevels.drill = 10;
    s.achievements = ["a", "b", "c"];
    s.fever.active.push({ kind: "frenzy", endsAt: 9000 });
    add(s, "drill", "topsoil", 4);
    add(s, "belt", "topsoil", 20);
    add(s, "ship-depot", "surface", 20);
    s.machines.push({ id: s.nextMachineId++, type: "drill", layer: "topsoil", slot: 9, tier: 2 });
    const v = machineInfo(s, CONTENT, { type: "drill", layer: "topsoil", tier: 2 })!;
    expect(v.breakdown).toEqual([
      "強化 ×2",
      "レベル ×1.1",
      "改良型 ×1.2",
      "実績 ×1.03",
      "フィーバー ×7",
    ]);
    expect(v.total).toBe(`合計 ×${Number((2 * 1.1 * 1.2 * 1.03 * 7).toFixed(2))}`);
    // 4台 + 改良型（10台分 × 1.2）＝ 16台分、1台 1 × 2 × 1.1、採掘が律速なので全部流れる
    expect(v.live).toBe(`いま ${formatJa(16 * 2 * 1.1)}/秒`);
    // ふつうの機械のカードにはティアの分は出さない
    expect(machineInfo(s, CONTENT, { type: "drill", layer: "topsoil" })!.breakdown).not.toContain(
      "改良型 ×1.2",
    );
  });

  it("says clearly when this stage is the layer's bottleneck", () => {
    const s = game();
    add(s, "drill", "topsoil", 10);
    add(s, "belt", "topsoil", 1);
    add(s, "ship-depot", "surface", 20);
    const belt = machineInfo(s, CONTENT, { type: "belt", layer: "topsoil" })!;
    expect(belt.bottleneck).toBe("この層のボトルネック：運搬が足りません");
    expect(machineInfo(s, CONTENT, { type: "drill", layer: "topsoil" })!.bottleneck).toBeNull();

    add(s, "belt", "topsoil", Math.ceil((10 * out("drill")) / out("belt")));
    expect(machineInfo(s, CONTENT, { type: "drill", layer: "topsoil" })!.bottleneck).toBe(
      "この層のボトルネック：採掘が足りません",
    );
    expect(machineInfo(s, CONTENT, { type: "belt", layer: "topsoil" })!.bottleneck).toBeNull();

    const jam = game();
    add(jam, "drill", "topsoil", 30);
    add(jam, "belt", "topsoil", 30);
    add(jam, "ship-depot", "surface", 1);
    expect(machineInfo(jam, CONTENT, { type: "ship-depot", layer: "surface" })!.bottleneck).toBe(
      "ボトルネック：出荷が足りません（全層で共有）",
    );
  });

  it("names both stages when mining and transport limit exactly together", () => {
    const s = game();
    add(s, "drill", "topsoil", 3 * out("belt"));
    add(s, "belt", "topsoil", 3 * out("drill"));
    add(s, "ship-depot", "surface", 20);
    expect(machineInfo(s, CONTENT, { type: "drill", layer: "topsoil" })!.bottleneck).toBe(
      "この層のボトルネック：採掘と運搬が同じだけ足りません（一緒に増やす）",
    );
    expect(machineInfo(s, CONTENT, { type: "belt", layer: "topsoil" })!.bottleneck).toBe(
      "この層のボトルネック：運搬と採掘が同じだけ足りません（一緒に増やす）",
    );
  });

  it("says a machine bound to a layer belongs there (also where an old save put it)", () => {
    const s = game(900);
    add(s, "gen-geo", "magma", 1);
    add(s, "gen-hydro", "topsoil", 1);
    expect(texts(machineInfo(s, CONTENT, { type: "gen-geo", layer: "magma" }))).toContain(
      "マグマ層専用（マグマの熱を使う）",
    );
    expect(texts(machineInfo(s, CONTENT, { type: "gen-hydro", layer: "topsoil" }))).toContain(
      "地底湖専用（地底湖の水を使う）",
    );
    add(s, "gen-coal", "magma", 1);
    const coal = texts(machineInfo(s, CONTENT, { type: "gen-coal", layer: "magma" }));
    expect(coal.some((x) => x.includes("専用"))).toBe(false);
  });

  it("is null for a machine that is no longer there", () => {
    const s = game();
    add(s, "drill", "topsoil", 1);
    expect(machineInfo(s, CONTENT, { type: "belt", layer: "topsoil" })).toBeNull();
    expect(machineInfo(s, CONTENT, { type: "nope", layer: "topsoil" })).toBeNull();
  });

  it("counts only the machines of this type in this layer (per-layer model)", () => {
    const s = game(SECOND.startDepth + 1);
    add(s, "drill", "topsoil", 4);
    add(s, "drill", SECOND.id, 2);
    expect(machineInfo(s, CONTENT, { type: "drill", layer: "topsoil" })!.count).toBe(
      "この層に 4台",
    );
    expect(machineInfo(s, CONTENT, { type: "drill", layer: SECOND.id })!.count).toBe(
      "この層に 2台",
    );
  });
});

describe("placeCard", () => {
  const bounds = { left: 8, top: 8, right: 900, bottom: 792 };
  const size = { w: 260, h: 180 };
  it("goes below-right of the pointer when it fits", () => {
    expect(placeCard({ x: 100, y: 100 }, size, bounds)).toEqual({ left: 116, top: 116 });
  });
  it("flips to the left / above near the right and bottom edges", () => {
    expect(placeCard({ x: 800, y: 700 }, size, bounds)).toEqual({
      left: 800 - 16 - 260,
      top: 700 - 16 - 180,
    });
  });
  it("stays inside the bounds even when nothing fits", () => {
    const p = placeCard({ x: 5, y: 5 }, { w: 2000, h: 2000 }, bounds);
    expect(p).toEqual({ left: 8, top: 8 });
    const q = placeCard({ x: 150, y: 120 }, size, { left: 0, top: 0, right: 300, bottom: 250 });
    expect(q.left).toBeGreaterThanOrEqual(0);
    expect(q.left + size.w).toBeLessThanOrEqual(300);
    expect(q.top).toBeGreaterThanOrEqual(0);
    expect(q.top + size.h).toBeLessThanOrEqual(250);
  });
});

describe("machineInfo: merged machines", () => {
  it("says 改良型・10台分 / 上位型・100台分 for the machine shown, counts units, and uses less power", () => {
    const s = game(SECOND.startDepth + 1);
    add(s, "smelter", SECOND.id, 3);
    s.machines.push({ id: s.nextMachineId++, type: "smelter", layer: SECOND.id, slot: 3, tier: 2 });
    s.machines.push({ id: s.nextMachineId++, type: "smelter", layer: SECOND.id, slot: 4, tier: 3 });
    const at = (tier?: number) =>
      machineInfo(s, CONTENT, { type: "smelter", layer: SECOND.id, ...(tier ? { tier } : {}) })!;
    expect(at().tier).toBeNull();
    expect(at(1).tier).toBeNull();
    expect(at(2).tier).toBe("改良型・10台分");
    expect(at(3).tier).toBe("上位型・100台分");
    expect(at(2).count).toBe("この層に 113台");
    const each = powerUse("smelter");
    expect(texts(at(2))).toContain(
      t("info.power.use", {
        total: formatJa(each * (3 + 10 * 0.8 + 100 * 0.8 * 0.8)),
        each: formatJa(each),
      }),
    );
  });
});
