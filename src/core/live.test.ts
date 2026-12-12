import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import {
  ANIM_IDLE,
  ANIM_MAX,
  animKey,
  animRate,
  computeLive,
  liveFor,
  machineBreakdown,
  machineNow,
} from "./live";
import { computeRates, ratesFor, stageFlows } from "./rates";
import { newGame } from "./state";
import { tierUnits } from "./tier";
import type { GameState, MachineInstance } from "./types";

/** 新しいゲーム（猫はすねている：機嫌のボーナス ×1.1 を入れない）。 */
function game(): GameState {
  const s = newGame(0);
  s.cat.mood = 0;
  return s;
}

function put(s: GameState, type: string, layer: string, n: number, tier?: 2 | 3): void {
  for (let i = 0; i < n; i++) {
    const m: MachineInstance = { id: s.nextMachineId++, type, layer, slot: s.machines.length };
    if (tier) m.tier = tier;
    s.machines.push(m);
  }
}

/** 表土：運搬が足りない＋精錬が足りない。岩盤：電動の機械が多く電力不足。 */
function seeded(): GameState {
  const s = game();
  s.depth = 400;
  s.money = 1e30;
  put(s, "drill", "topsoil", 5);
  put(s, "belt", "topsoil", 1);
  put(s, "smelter", "topsoil", 1);
  put(s, "drill-fast", "bedrock", 2);
  put(s, "belt", "bedrock", 20);
  put(s, "smelter", "bedrock", 2);
  put(s, "gen-coal", "bedrock", 1);
  put(s, "ship-depot", "surface", 30);
  return s;
}

describe("live numbers on the map (Ruling AY)", () => {
  it("per-stage numbers equal the flows and the layer lines (bottleneck and power short)", () => {
    const s = seeded();
    const rates = computeRates(s, CONTENT);
    const live = computeLive(s, CONTENT, rates);
    const flows = stageFlows(s, CONTENT);
    expect(rates.powerEfficiency).toBeLessThan(1);
    expect(live.power).toMatchObject({
      gen: rates.powerGen,
      use: rates.powerUse,
      efficiency: rates.powerEfficiency,
    });
    expect(live.power.util).toBe(1);
    for (const layer of ["topsoil", "bedrock"]) {
      const f = flows.layers.get(layer)!;
      const l = live.layers.get(layer)!;
      const line = rates.lines.find((x) => x.layer === layer)!;
      for (const st of ["mine", "transport", "smelt"] as const) {
        expect(l.stages[st]!.rate).toBeCloseTo(f[st].flow, 9);
        expect(l.stages[st]!.capacity).toBeCloseTo(f[st].capacity, 9);
        expect(l.stages[st]!.util).toBeCloseTo(
          f[st].capacity > 0 ? f[st].flow / f[st].capacity : 0,
        );
      }
      expect(l.stages.mine!.bottleneck).toBe(line.bottleneck === "mine");
      expect(l.stages.transport!.bottleneck).toBe(line.bottleneck === "transport");
      expect(l.stages.smelt!.bottleneck).toBe(line.smeltShort && line.ingot > 0);
      expect(l.money).toBe(line.moneyPerSec);
    }
    // 表土は運搬が足りない、岩盤は電力不足で採掘が律速
    expect(live.layers.get("topsoil")!.stages.transport!.bottleneck).toBe(true);
    expect(live.layers.get("topsoil")!.stages.smelt!.bottleneck).toBe(true);
    expect(live.layers.get("bedrock")!.stages.mine!.bottleneck).toBe(true);
    // 機械の無い層は出さない
    expect(live.layers.has("iron")).toBe(false);
  });

  it("a layer without smelters shows no smelt numbers", () => {
    const s = game();
    put(s, "drill", "topsoil", 2);
    put(s, "belt", "topsoil", 1);
    const live = computeLive(s, CONTENT, computeRates(s, CONTENT));
    const l = live.layers.get("topsoil")!;
    expect(l.stages.mine).toBeDefined();
    expect(l.stages.transport).toBeDefined();
    expect(l.stages.smelt).toBeUndefined();
  });

  it("the stage multiplier is the machines' multiplier (×1.0 with nothing bought)", () => {
    const s = game();
    put(s, "drill", "topsoil", 2);
    put(s, "belt", "topsoil", 1);
    expect(
      computeLive(s, CONTENT, computeRates(s, CONTENT)).layers.get("topsoil")!.stages.mine!.mul,
    ).toBe(1);
    s.upgrades.push("drill-1", "stage-mine");
    expect(
      computeLive(s, CONTENT, computeRates(s, CONTENT)).layers.get("topsoil")!.stages.mine!.mul,
    ).toBeCloseTo(3);
  });

  it("is not rebuilt while the rates are the same object", () => {
    const s = seeded();
    const a = liveFor(s, CONTENT, ratesFor(s, CONTENT));
    s.money += 5;
    s.now += 100;
    expect(liveFor(s, CONTENT, ratesFor(s, CONTENT))).toBe(a);
    put(s, "drill", "topsoil", 1);
    expect(liveFor(s, CONTENT, ratesFor(s, CONTENT))).not.toBe(a);
  });
});

describe("machine animation clock", () => {
  it("money-only multipliers do not speed machines up: utilization still shows (Ruling BA)", () => {
    const s = game();
    s.depth = 60;
    s.cat.mood = 100;
    s.upgrades.push("global-1", "kitten-1");
    s.blueprints.upgrades.push("bp-global");
    s.achievements = Array.from({ length: 40 }, (_, i) => `a${i}`);
    s.blueprints.total = 300;
    s.machineLevels = { belt: 10 };
    // 表土：ベルトは全力（運搬が律速）。岩盤：ベルトは 3 割ほどしか動かない
    put(s, "drill", "topsoil", 10);
    put(s, "belt", "topsoil", 1);
    put(s, "drill", "bedrock", 1);
    put(s, "belt", "bedrock", 1);
    put(s, "ship-depot", "surface", 30);
    const rates = computeRates(s, CONTENT);
    const live = computeLive(s, CONTENT, rates);
    expect(live.layers.get("topsoil")!.stages.transport!.mul).toBeGreaterThan(5);
    const full = live.anim.get(animKey("topsoil", "belt"))!;
    const part = live.anim.get(animKey("bedrock", "belt"))!;
    expect(live.util.get(animKey("bedrock", "belt"))).toBeCloseTo(1 / (3 * 1.1), 5);
    const level = 1 + 0.25 * Math.log2(1.1); // レベル ×1.1 だけ（log で縮める）
    expect(full).toBeCloseTo(level);
    expect(part).toBeCloseTo(level / (3 * 1.1));
    expect(full).toBeLessThan(ANIM_MAX);
  });

  it("a machine with ×8 speed upgrades: 1.75 at full use, 0.875 at half use (Ruling BA2)", () => {
    const s = game();
    // ベルト ×2 ×2（アップグレード）× 2（設計図の運搬の強化）= ×8
    s.upgrades.push("belt-1", "belt-2");
    s.blueprints.upgrades.push("bp-transport");
    put(s, "belt", "topsoil", 1); // 能力 3 × 8 = 24/秒
    put(s, "drill", "topsoil", 24); // 全力：24/秒
    put(s, "belt", "bedrock", 1);
    put(s, "drill", "bedrock", 12); // 半分：12/秒
    put(s, "ship-depot", "surface", 40);
    s.depth = 60;
    const live = computeLive(s, CONTENT, computeRates(s, CONTENT));
    expect(live.util.get(animKey("topsoil", "belt"))).toBeCloseTo(1, 9);
    expect(live.util.get(animKey("bedrock", "belt"))).toBeCloseTo(0.5, 9);
    expect(live.anim.get(animKey("topsoil", "belt"))).toBeCloseTo(1.75, 9);
    expect(live.anim.get(animKey("bedrock", "belt"))).toBeCloseTo(0.875, 9);
  });

  it("a fever gives a visible bump", () => {
    const s = game();
    s.now = 1000;
    put(s, "drill", "topsoil", 1);
    put(s, "belt", "topsoil", 1);
    put(s, "ship-depot", "surface", 2);
    const before = computeLive(s, CONTENT, computeRates(s, CONTENT)).anim.get(
      animKey("topsoil", "belt"),
    )!;
    s.fever.specials.push({ stage: "mine", mul: 1.5, endsAt: 9000 });
    const after = computeLive(s, CONTENT, computeRates(s, CONTENT)).anim.get(
      animKey("topsoil", "belt"),
    )!;
    expect(after).toBeCloseTo(before * 1.5);
  });

  it("idle 0.15, full 1, power-short scaled, clamped at 2", () => {
    expect(animRate(0, 1, false)).toBe(ANIM_IDLE);
    expect(animRate(0, 1, true, 5)).toBe(ANIM_IDLE);
    expect(animRate(1, 1, false)).toBe(1);
    expect(animRate(1, 1, true)).toBe(1);
    expect(animRate(1, 0.5, true)).toBe(0.5);
    // 電動でない機械は電力不足でも遅くならない
    expect(animRate(1, 0.5, false)).toBe(1);
    // 速さの倍率は log で縮める（Ruling BA2）：×8 で 1.75、半分の稼働で 0.875
    expect(animRate(1, 1, false, 8)).toBeCloseTo(1.75, 12);
    expect(animRate(0.5, 1, false, 8)).toBeCloseTo(0.875, 12);
    expect(animRate(1, 1, false, 2)).toBeCloseTo(1.25, 12);
    expect(animRate(1, 1, false, 1.1)).toBeCloseTo(1 + 0.25 * Math.log2(1.1), 12);
    // ×1 未満の速さは 1 として扱う
    expect(animRate(1, 1, false, 0.9)).toBe(1);
    // 後半の大きな倍率でも、稼働率の違いは見える
    expect(animRate(0.3, 1, false, 64)).toBeCloseTo(0.75, 12);
    expect(animRate(1, 1, false, 64)).toBe(ANIM_MAX);
    // フィーバーの弾みは後から掛ける
    expect(animRate(0.5, 1, false, 8, 1.5)).toBeCloseTo(0.875 * 1.5, 12);
    expect(animRate(1, 1, false, 1, 7)).toBe(ANIM_MAX);
    expect(animRate(1, 1, false, 4096)).toBe(ANIM_MAX);
    expect(animRate(1, 0.01, true)).toBe(ANIM_IDLE);
  });

  it("machines in the seeded factory get their stage's rate", () => {
    const s = seeded();
    const live = computeLive(s, CONTENT, computeRates(s, CONTENT));
    // 表土のベルトは詰まっていて全力（×1）、岩盤の電動ドリルは電力不足の分だけ遅い
    expect(live.anim.get(animKey("topsoil", "belt"))).toBe(1);
    expect(live.anim.get(animKey("bedrock", "drill-fast"))).toBeCloseTo(live.power.efficiency);
    // 岩盤のベルトは採掘が足りずほとんど空回り
    expect(live.anim.get(animKey("bedrock", "belt"))!).toBeLessThan(0.5);
  });
});

/**
 * 1 つの層に採掘機 1 種類、運搬・出荷はたっぷり、精錬なし：その層の稼ぎ =
 * 台数分 × 出力 × 鉱石の値段 × 合計の倍率（内訳の積）。rates が実際に使う倍率と同じか。
 */
function moneyCase(setup: (s: GameState) => { type: string; tier: 1 | 2 | 3; n: number }) {
  const s = game();
  s.depth = 60;
  s.money = 1e30;
  put(s, "belt", "topsoil", 400);
  put(s, "ship-depot", "surface", 400);
  put(s, "gen-coal", "bedrock", 300);
  const { type, tier, n } = setup(s);
  put(s, type, "topsoil", n, tier === 1 ? undefined : tier);
  const rates = computeRates(s, CONTENT);
  expect(rates.powerEfficiency).toBe(1);
  const line = rates.lines.find((l) => l.layer === "topsoil")!;
  expect(line.bottleneck).toBe("mine");
  const def = CONTENT.machines.find((m) => m.id === type)!;
  const b = machineBreakdown(s, CONTENT, type, "topsoil", tier)!;
  let product = 1;
  for (const p of b.parts) product *= p.mul;
  expect(product).toBeCloseTo(b.total, 12);
  const oreValue = CONTENT.layers[0]!.oreValue;
  const units = n * tierUnits(tier);
  expect(line.moneyPerSec / (units * def.output * oreValue)).toBeCloseTo(b.total, 9);
  return b;
}

describe("multiplier breakdown on the machine card", () => {
  it("nothing bought: no parts, ×1", () => {
    const b = moneyCase(() => ({ type: "drill", tier: 1, n: 3 }));
    expect(b.parts).toEqual([]);
    expect(b.total).toBe(1);
  });

  it("upgrades, blueprint upgrades, stage effects and levels", () => {
    const b = moneyCase((s) => {
      s.upgrades.push("drill-1", "drill-2", "stage-mine", "global-1");
      s.blueprints.upgrades.push("bp-mine");
      s.machineLevels = { drill: 7 };
      return { type: "drill", tier: 1, n: 4 };
    });
    expect(b.parts.map((p) => p.key)).toEqual(["upgrade", "level"]);
    expect(b.parts[1]!.mul).toBeCloseTo(1.07);
  });

  it("tiers: 改良型 and 上位型", () => {
    const b2 = moneyCase(() => ({ type: "drill", tier: 2, n: 2 }));
    expect(b2.parts).toEqual([{ key: "tier", mul: expect.closeTo(1.2) }]);
    const b3 = moneyCase(() => ({ type: "drill", tier: 3, n: 1 }));
    expect(b3.parts).toEqual([{ key: "tier", mul: expect.closeTo(1.44) }]);
  });

  it("layer settings: overclock and modules (speed, value)", () => {
    const b = moneyCase((s) => {
      s.layerSettings = { topsoil: { overclock: true, slots: 2, modules: ["speed", "prod"] } };
      return { type: "drill-fast", tier: 1, n: 2 };
    });
    expect(b.parts.map((p) => p.key)).toEqual(["layer"]);
    expect(b.parts[0]!.mul).toBeCloseTo(1.25 * 1.25 * 0.9 * 1.15);
  });

  it("fever and specials", () => {
    const b = moneyCase((s) => {
      s.now = 1000;
      s.fever.active.push({ kind: "frenzy", endsAt: 5000 });
      s.fever.specials.push({ stage: "mine", mul: 3, endsAt: 5000 });
      return { type: "drill", tier: 1, n: 3 };
    });
    expect(b.parts).toEqual([{ key: "fever", mul: 21 }]);
  });

  it("kitten, happy cat, achievements and blueprints", () => {
    const b = moneyCase((s) => {
      s.upgrades.push("kitten-1");
      s.cat.mood = 100;
      s.cat.upgrades.push("cat-global");
      s.achievements = Array.from({ length: 10 }, (_, i) => `a${i}`);
      s.blueprints.total = 20;
      return { type: "drill", tier: 1, n: 3 };
    });
    expect(b.parts.map((p) => p.key)).toEqual(["cat", "achievement", "blueprint"]);
    expect(b.parts[1]!.mul).toBeCloseTo(1.1);
    expect(b.parts[2]!.mul).toBeCloseTo(1.2);
  });

  it("everything at once", () => {
    const b = moneyCase((s) => {
      s.now = 1000;
      s.upgrades.push("stage-mine", "kitten-2");
      s.machineLevels = { "drill-fast": 3 };
      s.layerSettings = { topsoil: { overclock: true, slots: 1, modules: ["eff"] } };
      s.fever.active.push({ kind: "frenzy", endsAt: 5000 });
      s.cat.mood = 100;
      s.achievements = ["x", "y"];
      s.blueprints.total = 3;
      return { type: "drill-fast", tier: 2, n: 1 };
    });
    expect(b.parts.map((p) => p.key)).toEqual([
      "upgrade",
      "level",
      "tier",
      "layer",
      "cat",
      "achievement",
      "blueprint",
      "fever",
    ]);
  });

  it("generators only take their own machine effects", () => {
    const s = game();
    s.upgrades.push("global-1");
    s.machineLevels = { "gen-coal": 10 };
    put(s, "gen-coal", "topsoil", 2);
    const b = machineBreakdown(s, CONTENT, "gen-coal", "topsoil")!;
    expect(b.parts).toEqual([{ key: "level", mul: expect.closeTo(1.1) }]);
    expect(computeRates(s, CONTENT).powerGen).toBeCloseTo(2 * 10 * b.total);
  });

  it("いま: units × per-unit rate × utilization", () => {
    const s = seeded();
    const rates = computeRates(s, CONTENT);
    const flows = stageFlows(s, CONTENT);
    // 表土の運搬はベルト 1 種類だけ：いまの量 = 運搬の実際の流れ
    expect(machineNow(s, CONTENT, "belt", "topsoil", rates)).toBeCloseTo(
      flows.layers.get("topsoil")!.transport.flow,
    );
    expect(machineNow(s, CONTENT, "drill-fast", "bedrock", rates)).toBeCloseTo(
      flows.layers.get("bedrock")!.mine.flow,
    );
    expect(machineNow(s, CONTENT, "drill", "iron", rates)).toBeNull();
  });
});

describe("per-layer earnings (Ruling AY 6)", () => {
  it("each layer's money is its LayerLine.moneyPerSec and the shares sum to 100%", () => {
    const s = seeded();
    put(s, "drill", "iron", 6);
    put(s, "belt", "iron", 3);
    const rates = computeRates(s, CONTENT);
    const live = computeLive(s, CONTENT, rates);
    let sum = 0;
    for (const l of rates.lines) {
      const ll = live.layers.get(l.layer);
      if (!ll) continue;
      expect(ll.money).toBe(l.moneyPerSec);
      expect(ll.share).toBeCloseTo(l.moneyPerSec / rates.moneyPerSec);
      sum += ll.share!;
    }
    expect(sum).toBeCloseTo(1, 9);
  });

  it("no share when only one layer earns", () => {
    const s = game();
    put(s, "drill", "topsoil", 2);
    put(s, "belt", "topsoil", 1);
    put(s, "ship-depot", "surface", 2);
    const live = computeLive(s, CONTENT, computeRates(s, CONTENT));
    expect(live.layers.get("topsoil")!.money).toBeGreaterThan(0);
    expect(live.layers.get("topsoil")!.share).toBeNull();
  });
});
