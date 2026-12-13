import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { collectEffects, mult } from "../core/effects";
import { Game } from "../core/game";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { CAT_HOUSE, CITY_SPOTS, SHAFT_X, SURFACE_WORKSHOP } from "../render/world";
import { cityBuildings } from "../render/surface-logic";
import { cityView, pourButtons } from "./city-view";
import { buildView, shopTabs } from "./hud-view";

const C = CONTENT;
const COST = C.city.map((d) => d.cost);
const state = (mut?: (s: GameState) => void) => {
  const s = newGame(1_000);
  mut?.(s);
  return s;
};
const second = (mut?: (s: GameState) => void) =>
  state((s) => {
    s.stats.relocations = 1;
    mut?.(s);
  });
const view = (s: GameState) => buildView(new Game({ content: C, state: s, rng: () => 0.5 }));
const put = (s: GameState, type: string, n: number) => {
  for (let i = 0; i < n; i++)
    s.machines.push({ id: s.nextMachineId++, type, layer: "topsoil", slot: i });
};

describe("the city tab", () => {
  it("is only in the shop from the second run", () => {
    expect(view(state()).cityTab).toBe(false);
    expect(view(second()).cityTab).toBe(true);
    expect(shopTabs(false, false)).not.toContain("city");
    expect(shopTabs(true, true)).toEqual([
      "machines",
      "effects",
      "cat",
      "prestige",
      "city",
      "achievements",
      "extras",
    ]);
  });

  it("shows built, building and locked stages, with progress only on the one being built", () => {
    const v = cityView(
      second((s) => {
        s.city.built = 1;
        s.city.poured = COST[1]! / 4;
      }),
      C,
    );
    expect(v.stages.map((r) => r.state)).toEqual([
      "done",
      "building",
      "locked",
      "locked",
      "locked",
    ]);
    expect(v.stages[0]!.name).toBe("社員寮");
    expect(v.stages[1]!.progress!.ratio).toBeCloseTo(0.25);
    expect(v.stages[1]!.progress!.text).toContain("G");
    expect(v.stages.filter((r) => r.progress)).toHaveLength(1);
    expect(v.record).toBeNull();
  });

  it("offers 10%, 50% and all of the money, each up to what is left", () => {
    const b = pourButtons(
      second((s) => (s.money = 1_000)),
      C,
    )!;
    expect(b.map((x) => [x.id, x.amount, x.enabled])).toEqual([
      ["10", 100, true],
      ["50", 500, true],
      ["all", 1_000, true],
    ]);
    const near = pourButtons(
      second((s) => {
        s.money = COST[0]!;
        s.city.poured = COST[0]! - 300;
      }),
      C,
    )!;
    // 残りがお金より少なければ「残り」も出して、どのボタンも残りより多くは入れない
    expect(near.map((x) => x.id)).toEqual(["10", "50", "all", "rest"]);
    for (const x of near) expect(x.amount).toBeLessThanOrEqual(300);
    expect(near.at(-1)!.amount).toBe(300);
    const broke = pourButtons(second(), C)!;
    expect(broke.every((x) => !x.enabled)).toBe(true);
  });

  it("hides the buttons and shows the record once the city is complete", () => {
    const v = cityView(
      second(
        (s) =>
          (s.city = { built: 5, poured: 0, clearedAtPlayMs: 3_600_000, bestClearMs: 1_800_000 }),
      ),
      C,
    );
    expect(v.pour).toBeNull();
    expect(v.stages.every((r) => r.state === "done")).toBe(true);
    expect(v.record).toBe("完成までのプレイ時間 1時間0分（いちばん短い記録 30分）");
  });

  it("shows the record time once when the best is the same time", () => {
    const at = (cleared: number, best: number | null) =>
      cityView(
        second(
          (s) => (s.city = { built: 5, poured: 0, clearedAtPlayMs: cleared, bestClearMs: best }),
        ),
        C,
      ).record;
    expect(at(3_600_000, 3_600_000)).toBe("完成までのプレイ時間 1時間0分");
    expect(at(3_600_000, null)).toBe("完成までのプレイ時間 1時間0分");
    // 文字にして同じなら（数秒の違い）1つだけ
    expect(at(3_630_000, 3_601_000)).toBe("完成までのプレイ時間 1時間0分");
  });

  it("a stage already paid in full (poured == cost) can still be finished, without paying", () => {
    const s = second((x) => {
      x.city.built = 1;
      x.city.poured = COST[1]!;
      x.money = 12_345;
    });
    const b = pourButtons(s, C)!;
    expect(b).toEqual([
      { id: "finish", label: "完成させる", amount: 0, amountText: "0 G", enabled: true },
    ]);
    // ボタンと同じ呼び方（Game.pourCity(amount)）で完成し、お金は減らない
    const g = new Game({ content: C, state: s, rng: () => 0.5 });
    const r = g.pourCity(b[0]!.amount);
    expect(r?.completed).toBe(1);
    expect(g.state.city.built).toBe(2);
    expect(g.state.city.poured).toBe(0);
    expect(g.state.money).toBe(12_345);
    // 次の段階はふつうのボタンに戻る
    expect(pourButtons(g.state, C)!.map((x) => x.id)).toEqual(["10", "50", "all"]);
  });
});

describe("the expensive upgrades (mastery and reform)", () => {
  const masters = C.upgrades.filter((u) => /-master-\d$/.test(u.id));
  const reforms = C.upgrades.filter((u) => /^global-[4-8]$/.test(u.id));
  const deep = (s: GameState) => {
    s.depth = 100_000;
    s.upgrades = C.upgrades.filter((u) => u.unlock?.hidden !== true).map((u) => u.id);
  };

  it("there are five of each mastery and five reforms", () => {
    expect(masters).toHaveLength(20);
    expect(reforms).toHaveLength(5);
  });

  it("stay out of sight in the first run, even with many machines", () => {
    const s = state((x) => {
      deep(x);
      put(x, "drill", 900);
    });
    const v = view(s);
    const ids = [...v.upgrades.map((u) => u.id), ...v.upgradesLocked.map((u) => u.id)];
    expect(ids.some((id) => id.includes("-master-") || /^global-[4-8]$/.test(id))).toBe(false);
  });

  it("open in the second run by machine count (mastery) and depth (reform)", () => {
    const s = second((x) => {
      deep(x);
      put(x, "drill", 120);
    });
    const v = view(s);
    const open = v.upgrades.map((u) => u.id);
    expect(open).toEqual(expect.arrayContaining(["mine-master-1", "mine-master-2", "global-4"]));
    expect(open).not.toContain("mine-master-3");
    // まだのものは、要る台数の少ない順に「？？？」で見せる
    const locked = v.upgradesLocked;
    expect(locked.length).toBeGreaterThan(0);
    expect(locked.every((l) => l.id.includes("-master-"))).toBe(true);
    expect(locked[0]!.text).toContain("台");
    expect(locked[0]!.text).not.toContain("移転");
  });

  it("a mastery makes its stage 1.5 times faster", () => {
    const s = second();
    const before = mult(collectEffects(s, C), { kind: "stage", stage: "mine" });
    s.upgrades.push("mine-master-1");
    expect(mult(collectEffects(s, C), { kind: "stage", stage: "mine" }) / before).toBeCloseTo(1.5);
  });
});

describe("city buildings on the surface", () => {
  it("draws 0..5 buildings, ignoring odd values", () => {
    expect([-1, 0, 2.9, 5, 99, Number.NaN].map(cityBuildings)).toEqual([0, 0, 2, 5, 5, 0]);
  });

  it("stands left to right between the shaft and the workshop", () => {
    expect(CITY_SPOTS).toHaveLength(5);
    for (let i = 1; i < CITY_SPOTS.length; i++) {
      expect(CITY_SPOTS[i]!.x).toBeGreaterThanOrEqual(CITY_SPOTS[i - 1]!.x + CITY_SPOTS[i - 1]!.w);
    }
    expect(CITY_SPOTS[0]!.x).toBeGreaterThan(SHAFT_X + 48);
    const last = CITY_SPOTS.at(-1)!;
    expect(last.x + last.w).toBeLessThanOrEqual(SURFACE_WORKSHOP.x);
    expect(last.x + last.w).toBeLessThan(CAT_HOUSE.x);
  });
});
