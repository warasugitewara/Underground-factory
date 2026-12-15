import { describe, it, expect, vi } from "vite-plus/test";
import { BALANCE, CONTENT, t } from "../content";
import { machineCost } from "../core/actions";
import { Game } from "../core/game";
import { newGame } from "../core/state";
import { BALANCE_REV } from "../core/types";
import type { MapView } from "../render/map-view";
import type { SaveStatus } from "../save/autosave";
import { toShareText } from "../save/transfer";
import { formatGain } from "./shop-rows";
import {
  bottleneckText,
  buildView,
  clock,
  createHud,
  faceOnScreen,
  formatCount,
  guideReviewRows,
  guideShift,
  guideText,
  overlaps,
  type HudSaver,
} from "./hud.svelte";
import { GUIDE_END, GUIDE_FINISHED } from "../core/guide";

const T0 = 1_000_000;
const game = (mut?: (s: ReturnType<typeof newGame>) => void) => {
  const s = newGame(T0);
  mut?.(s);
  return new Game({ content: CONTENT, state: s, rng: () => 0.5 });
};

const def = (id: string) => CONTENT.machines.find((m) => m.id === id)!;

/** HUD が使う保存の操作の代わり。「はじめから」の前の工場は slot に持つ。 */
const stubSaver = (over: Partial<HudSaver> = {}) => {
  let slot: { state: ReturnType<typeof newGame>; savedAt: number } | null = null;
  return {
    saveNow: vi.fn(),
    snapshotNow: vi.fn(() => true),
    keepBeforeReset: vi.fn((): "ok" | "keptEarlier" | "otherTab" | "failed" => "ok"),
    beforeReset: vi.fn(() => (slot ? { ...slot, state: structuredClone(slot.state) } : null)),
    setSlot(state: ReturnType<typeof newGame> | null) {
      slot = state ? { state, savedAt: state.now } : null;
    },
    ...over,
  };
};

const stubMap = (): MapView => ({
  render: () => {},
  camera: () => ({ x: 0, y: 0, zoom: 1 }),
  jumpToDepth: vi.fn(),
  jumpToFrontier: vi.fn(),
  zoomBy: vi.fn(),
  onCameraChange: () => () => {},
  viewHint: () => null,
  onMachineHover: () => () => {},
  onOpenHouse: () => () => {},
  setInsetRight: vi.fn(),
  setInsetTop: vi.fn(),
  setNumbers: vi.fn(),
  destroy: () => {},
});

describe("buildView", () => {
  it("lists unlocked machines with prices and previews locked ones", () => {
    const drillCost = machineCost(def("drill"), 0);
    const beltCost = machineCost(def("belt"), 0);
    const v = buildView(game((s) => (s.money = drillCost)));
    const drill = v.machines.find((m) => m.id === "drill")!;
    expect(drill.costText).toBe(t("ui.moneyValue", { n: formatCount(drillCost) }));
    expect(drill.affordable).toBe(true);
    expect(drill.count).toBe(0);
    expect(v.machines.find((m) => m.id === "belt")!.affordable).toBe(drillCost >= beltCost);
    // 深さ0で解放されるものだけが並び、残りは近い順に「？？？」
    const open = CONTENT.machines.filter(
      (m) => !m.unlock.depth && !m.unlock.machine && !m.unlock.blueprintUpgrade,
    );
    expect(v.machines.map((m) => m.id)).toEqual(open.map((m) => m.id));
    const nearest = Math.min(
      ...CONTENT.machines.filter((m) => m.unlock.depth).map((m) => m.unlock.depth!),
    );
    expect(v.machinesLocked.length).toBeGreaterThan(0);
    expect(v.machinesLocked.length).toBeLessThanOrEqual(3);
    expect(v.machinesLocked[0]!.text).toContain(t("ui.lock.depth", { depth: nearest }));
    expect(v.machinesLocked[0]!.text.startsWith("？？？")).toBe(true);
    expect(v.layers.map((l) => l.id)).toEqual([CONTENT.layers[0]!.id]);
  });

  it("prices layer machines for the chosen layer and counts only that layer", () => {
    const bedrock = CONTENT.layers.find((l) => l.id === "bedrock")!;
    const g = game((s) => {
      s.depth = 60;
      s.money = 1e9;
    });
    for (let i = 0; i < 3; i++) expect(g.buyMachine("drill", "topsoil")).toBe(true);
    const top = buildView(g, "topsoil").machines.find((m) => m.id === "drill")!;
    expect(top.count).toBe(3);
    expect(top.costText).toBe(t("ui.moneyValue", { n: formatCount(machineCost(def("drill"), 3)) }));
    const deep = buildView(g, "bedrock").machines.find((m) => m.id === "drill")!;
    expect(deep.count).toBe(0);
    expect(deep.costText).toBe(
      t("ui.moneyValue", { n: formatCount(machineCost(def("drill"), 0, bedrock.costMul)) }),
    );
    // 地上の機械は層に関係なく全体の台数と値段
    const depot = buildView(g, "bedrock").machines.find((m) => m.id === "ship-depot")!;
    expect(depot.costText).toBe(
      t("ui.moneyValue", { n: formatCount(machineCost(def("ship-depot"), 0)) }),
    );
    // 層を指定しなければ、いちばん深い解放済みの層
    expect(buildView(g).machines.find((m) => m.id === "drill")!.count).toBe(0);
  });

  it("shows how many feeds remain until the next cat point", () => {
    const v = buildView(game((s) => (s.cat.pointProgress = 0.5)));
    expect(v.catPointProgress).toBeCloseTo(0.5);
    expect(v.feedsToNextPoint).toBe(2);
  });

  it("names the bottleneck stage of a layer line", () => {
    const g = game((s) => (s.money = 1e6));
    // ドリルの合計をベルト1台より多くして、運搬を詰まらせる
    const drills = Math.floor(def("belt").output / def("drill").output) + 1;
    for (let i = 0; i < drills; i++) expect(g.buyMachine("drill", "topsoil")).toBe(true);
    expect(g.buyMachine("belt", "topsoil")).toBe(true);
    // 出荷はベルト1台ぶん以上置く（出荷が先に詰まらないように）
    const depots = Math.ceil(def("belt").output / def("ship-depot").output);
    for (let i = 0; i < depots; i++) expect(g.buyMachine("ship-depot", "surface")).toBe(true);
    const v = buildView(g);
    expect(bottleneckText(v.lines.find((l) => l.layer === "topsoil"))).toBe(
      "いまのボトルネック：表土の運搬",
    );
    expect(bottleneckText({ layer: "topsoil", name: "表土", bottleneck: "ship" })).toBe(
      "いまのボトルネック：出荷",
    );
    // 採掘と運搬がちょうど同じだけ詰まっているときは両方（ショップの行の「一緒に増やす」と合わせる）
    expect(
      bottleneckText({
        layer: "topsoil",
        name: "表土",
        bottleneck: "mine",
        alsoLimits: "transport",
      }),
    ).toBe("いまのボトルネック：表土の採掘と運搬");
    expect(bottleneckText(undefined)).toBeNull();
  });

  it("shows active effects as chips, fever with its remaining time", () => {
    const v = buildView(
      game((s) => {
        s.fever.active = [{ kind: "frenzy", endsAt: T0 + 42_000 }];
      }),
    );
    expect(v.chips.find((c) => c.tone === "fever")!.label).toBe("鉱脈フィーバー ×7　0:42");
    expect(v.chips.find((c) => c.key === "cat")!.label).toBe(
      t("ui.chip.cat", { pct: Math.round(BALANCE.catBonusPct * 100) }),
    );
  });

  it("shows a stage special with its mul and time, and a combo chip first while 2+ fevers run", () => {
    const one = buildView(
      game((s) => {
        s.fever.specials = [{ stage: "transport", mul: 1 + 0.1 * 23, endsAt: T0 + 25_000 }];
      }),
    );
    const fevers = one.chips.filter((c) => c.tone === "fever");
    expect(fevers.map((c) => c.label)).toEqual(["運搬スペシャル ×3.3　0:25"]);
    const v = buildView(
      game((s) => {
        s.fever.active = [{ kind: "frenzy", endsAt: T0 + 42_000 }];
        s.fever.specials = [
          { stage: "transport", mul: 20, endsAt: T0 + 25_000 },
          { stage: "mine", mul: 2, endsAt: T0 }, // 切れている
        ];
      }),
    );
    expect(v.chips.filter((c) => c.tone === "fever").map((c) => c.label)).toEqual([
      "フィーバーコンボ ×2",
      "鉱脈フィーバー ×7　0:42",
      "運搬スペシャル ×20　0:25",
    ]);
    expect(v.chips[0]!.key).toBe("combo");
  });

  it("labels the spawn interval upgrade on the effect chips", () => {
    const v = buildView(game((s) => s.upgrades.push("fever-often", "fever-long")));
    const labels = v.chips.map((c) => c.label);
    expect(labels).toContain("鉱脈が出る間隔 −50%");
    expect(labels).toContain("フィーバー時間 ×2");
  });

  it("shows the kitten upgrades as one chip of their own, apart from the global chip", () => {
    const ach = (n: number) => CONTENT.achievements.slice(0, n).map((a) => a.id);
    const none = buildView(game((s) => (s.achievements = ach(25))));
    expect(none.chips.some((c) => c.key === "kitten")).toBe(false);
    const v = buildView(
      game((s) => {
        s.achievements = ach(25); // ミルク 100%
        s.upgrades = ["global-1", "kitten-1", "kitten-2"];
      }),
    );
    const byKey = new Map(v.chips.map((c) => [c.key, c]));
    // (1.10 × 1.125 − 1) × 100 = 23.75 → 24
    expect(byKey.get("kitten")).toEqual({
      key: "kitten",
      label: "子猫の手伝い +24%",
      tone: "amber",
    });
    const g1 = CONTENT.upgrades.find((u) => u.id === "global-1")!.effects[0]!.mul;
    expect(byKey.get("global")!.label).toBe(
      t("ui.chip.up", { name: t("ui.target.global"), pct: Math.round((g1 - 1) * 100) }),
    );
  });

  it("shows a kitten row in the effects tab with its real gain, and its lock by achievement count", () => {
    const ach = (n: number) => CONTENT.achievements.slice(0, n).map((a) => a.id);
    const g = game((s) => {
      s.cat.mood = 0;
      s.machines.push({ id: s.nextMachineId++, type: "drill", layer: "topsoil", slot: 0 });
      s.machines.push({ id: s.nextMachineId++, type: "belt", layer: "topsoil", slot: 0 });
      s.machines.push({ id: s.nextMachineId++, type: "ship-depot", layer: "surface", slot: 0 });
      s.achievements = ach(4);
      s.money = 1e9;
      // 子猫のほかはみな買ってある（未解放の一覧に残るのは子猫だけ）
      s.upgrades = CONTENT.upgrades.filter((u) => !u.id.startsWith("kitten-")).map((u) => u.id);
    });
    let v = buildView(g, null, 1, "effects");
    expect(v.upgrades.some((u) => u.id === "kitten-1")).toBe(false);
    expect(v.upgradesLocked[0]).toEqual({ id: "kitten-1", text: "？？？　実績5個 で解放" });
    g.state.achievements = ach(5);
    v = buildView(g, null, 1, "effects");
    const row = v.upgrades.find((u) => u.id === "kitten-1")!;
    expect(row.name).toBe("子猫の見習い");
    expect(row.desc).toBe("子猫が手伝う。猫のミルク100%につき生産 +10%（ミルクは実績1つで4%）。");
    // ミルク 20% × 0.10 = +2%
    const perSec = g.rates().moneyPerSec;
    expect(row.effect).toEqual({
      text: t("ui.gain.money", { rate: formatGain(perSec * 0.02) }),
      tone: "up",
    });
    expect(v.upgradesLocked[0]).toEqual({ id: "kitten-2", text: "？？？　実績10個 で解放" });
  });

  it("previews depth-locked upgrades before the ones that only need achievements", () => {
    // 深さ 0 で開くものはみな買ってある：残りは深さの要るものと子猫
    const shallow = CONTENT.upgrades.filter((u) => !u.unlock.depth && !u.id.startsWith("kitten-"));
    const v = buildView(
      game((s) => (s.upgrades = shallow.map((u) => u.id))),
      null,
      1,
      "effects",
    );
    expect(v.upgradesLocked).toHaveLength(3);
    for (const l of v.upgradesLocked) expect(l.text).toContain(" m");
    expect(v.upgradesLocked.some((l) => l.id.startsWith("kitten-"))).toBe(false);
  });

  it("shows one chip per purchased effect target, combining multipliers", () => {
    const powerUp = CONTENT.upgrades.find((u) =>
      u.effects.some((e) => e.target.kind === "powerUse"),
    )!;
    const powerMul = powerUp.effects.find((e) => e.target.kind === "powerUse")!.mul;
    const catBonus = CONTENT.catUpgrades.find((u) =>
      u.effects.some((e) => e.target.kind === "catBonus"),
    )!;
    const v = buildView(
      game((s) => {
        s.machineLevels.drill = 25; // 1レベル +1%
        s.upgrades = [powerUp.id];
        s.cat.upgrades = [catBonus.id];
      }),
    );
    const byKey = new Map(v.chips.map((c) => [c.key, c]));
    expect(byKey.get("machine:drill")!.label).toBe(
      t("ui.chip.up", { name: t(def("drill").nameKey), pct: 25 }),
    );
    expect(byKey.get("powerUse")!.label).toBe(
      t("ui.chip.down", { name: t("ui.target.powerUse"), pct: Math.round((1 - powerMul) * 100) }),
    );
    expect(byKey.get("powerUse")!.tone).toBe("teal");
    // 猫ボーナスの強化は「猫ごきげん」チップに含めるので、別のチップにしない
    expect(byKey.has("catBonus")).toBe(false);
    expect(v.chips.filter((c) => c.key === "cat")).toHaveLength(1);
    expect(new Set(v.chips.map((c) => c.key)).size).toBe(v.chips.length);
  });

  it("shows on each one-off upgrade what it adds now, and how long until it can be bought", () => {
    const g = game((s) => {
      s.cat.mood = 0;
      const put = (type: string, layer: string, n: number) => {
        for (let i = 0; i < n; i++)
          s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
      };
      put("drill", "topsoil", 1);
      put("belt", "topsoil", 2);
      put("ship-depot", "surface", 1); // 1 G/秒、採掘がボトルネック
      s.money = 40;
    });
    const v = buildView(g, null, 1, "effects");
    const drill = v.upgrades.find((u) => u.id === "drill-1")!;
    expect(drill.effect).toEqual({ text: "買うと +1.00/秒", tone: "up" });
    expect(drill.wait).toBe("あと1分"); // 100 G まで 60 G、1 G/秒
    const belt = v.upgrades.find((u) => u.id === "belt-1")!;
    expect(belt.effect).toEqual({ text: "いまは採掘がボトルネック", tone: "flat" });
    // 買える行には「あと」は無い
    g.state.money = 1e9;
    expect(buildView(g, null, 1, "effects").upgrades.every((u) => u.wait === undefined)).toBe(true);
  });

  it("multiplies effects on the same target into one chip", () => {
    const drillUps = CONTENT.upgrades.filter((u) =>
      u.effects.some((e) => e.target.kind === "machine" && e.target.id === "drill"),
    );
    expect(drillUps.length).toBeGreaterThan(1);
    let m = 1;
    for (const u of drillUps)
      for (const e of u.effects) if (e.target.kind === "machine") m *= e.mul;
    const v = buildView(game((s) => (s.upgrades = drillUps.map((u) => u.id))));
    const chip = v.chips.find((c) => c.key === "machine:drill")!;
    expect(chip.label).toContain(t(def("drill").nameKey));
    expect(chip.label).toContain(String(Number(m.toFixed(2))));
  });

  it("collapses chips beyond eight into a +N chip that lists the rest", () => {
    const v = buildView(
      game((s) => {
        s.upgrades = CONTENT.upgrades.map((u) => u.id);
        s.blueprints.upgrades = CONTENT.blueprintUpgrades.map((u) => u.id);
      }),
    );
    expect(v.chips).toHaveLength(8);
    const more = v.chips.at(-1)!;
    expect(more.key).toBe("more");
    const hidden = more.title!.split("\n");
    expect(more.label).toBe(t("ui.chip.more", { n: hidden.length }));
    expect(hidden.length).toBeGreaterThan(1);
    expect(hidden.some((h) => v.chips.some((c) => c.label === h))).toBe(false);
  });

  it("keeps the achievement chip (it opens the list) when chips collapse", () => {
    const v = buildView(
      game((s) => {
        s.upgrades = CONTENT.upgrades.map((u) => u.id);
        s.blueprints.upgrades = CONTENT.blueprintUpgrades.map((u) => u.id);
        s.achievements = ["earn-1k", "depth-50"];
      }),
    );
    expect(v.chips).toHaveLength(8);
    expect(v.chips.at(-2)!.key).toBe("more");
    expect(v.chips.at(-1)).toMatchObject({
      key: "ach",
      label: t("ui.chip.achievements", { pct: 2 }),
    });
    expect(v.chips.at(-2)!.title!.split("\n")).not.toContain(v.chips.at(-1)!.label);
  });

  it("prices machines for the buy amount and lists achievements", () => {
    const g = game((s) => (s.money = 1e6));
    const v = buildView(g, null, 10);
    expect(v.buyAmount).toBe(10);
    const drill = v.machines.find((m) => m.id === "drill")!;
    expect(drill.buyCount).toBe(10);
    expect(drill.amountText).toBe("×10");
    expect(buildView(g).buyAmount).toBe(1);
    expect(v.achievements.rows).toHaveLength(
      CONTENT.achievements.filter((a) => !a.requires).length,
    );
    // Ruling BC：実績タブのいちばん上の記録
    expect(v.records.title).toBe("記録");
    expect(v.records.rows.map((r) => r.id)).toEqual([
      "play",
      "away",
      "awayEarned",
      "awayLongest",
      "runPlay",
      "runAway",
    ]);
    expect(buildView(g, null, 1, "machines").records.rows).toEqual([]);
    expect(buildView(g, null, 1, "achievements").records.rows).toHaveLength(6);
  });

  it("reports feeding cooldown", () => {
    const v = buildView(game((s) => (s.cat.lastFedAt = T0 - 60_000)));
    expect(v.canFeed).toBe(false);
    expect(v.feedCooldownMs).toBe(BALANCE.catFeedCooldownMs - 60_000);
  });
});

describe("formatting helpers", () => {
  it("formats counts without decimals and clocks as m:ss", () => {
    expect(formatCount(7)).toBe("7");
    expect(formatCount(0)).toBe("0");
    expect(formatCount(1234)).toBe("1,234");
    expect(formatCount(123_456)).toBe("12.3万");
    expect(clock(42_000)).toBe("0:42");
    expect(clock(61_500)).toBe("1:02");
  });
});

describe("createHud welcome", () => {
  it("shows the welcome even when the offline gap was applied before the HUD existed", () => {
    const g = game();
    g.advance(T0);
    g.advance(T0 + 3_600_000);
    const hud = createHud(g, stubMap(), stubSaver(), () => null);
    try {
      expect(hud.welcome?.elapsedMs).toBe(3_600_000);
      expect(g.takeOfflineReport()).toBeNull();
    } finally {
      hud.destroy();
    }
  });

  it("shows the welcome for a gap that happens after creation", () => {
    const g = game();
    const hud = createHud(g, stubMap(), stubSaver(), () => null);
    try {
      expect(hud.welcome).toBeNull();
      g.advance(T0);
      g.advance(T0 + 120_000);
      expect(hud.welcome?.elapsedMs).toBe(120_000);
      hud.dismissWelcome();
      expect(hud.welcome).toBeNull();
    } finally {
      hud.destroy();
    }
  });
});

describe("buildView builds only the open shop tab (P3)", () => {
  /** 機械・効果・猫・設計図・実績のどのタブにも中身がある状態。 */
  const rich = () =>
    game((s) => {
      s.money = 1e12;
      s.cat.points = 50;
      s.earnedAllTime = 1e30;
      s.machines.push({ id: 1, type: "drill", layer: "topsoil", slot: 0 });
      s.nextMachineId = 2;
    });
  const all = buildView(rich());

  it("without a tab it builds every tab (as before)", () => {
    expect(all.machines.length).toBeGreaterThan(0);
    expect(all.upgrades.length).toBeGreaterThan(0);
    expect(all.catUpgrades.length).toBeGreaterThan(0);
    expect(all.levels.length).toBeGreaterThan(0);
    expect(all.bpUpgrades.length).toBeGreaterThan(0);
    expect(all.achievements.rows.length).toBeGreaterThan(0);
  });

  it.each([
    ["machines", ["machines", "machinesLocked"]],
    ["effects", ["upgrades", "upgradesLocked"]],
    ["cat", ["catUpgrades", "levels"]],
    ["prestige", ["bpUpgrades", "bpUpgradesLocked"]],
    ["achievements", ["achievements"]],
  ] as const)("the %s tab gets its rows; the other tabs' rows are left empty", (tab, own) => {
    const v = buildView(rich(), null, 1, tab);
    const lists = [
      "machines",
      "machinesLocked",
      "upgrades",
      "upgradesLocked",
      "catUpgrades",
      "levels",
      "bpUpgrades",
      "bpUpgradesLocked",
    ] as const;
    for (const k of lists) {
      if ((own as readonly string[]).includes(k)) expect(v[k], k).toEqual(all[k]);
      else expect(v[k], k).toEqual([]);
    }
    if (tab === "achievements") expect(v.achievements).toEqual(all.achievements);
    else expect(v.achievements.rows).toEqual([]);
    // いつも見えている部分はタブに関係なく同じ
    for (const k of [
      "money",
      "moneyPerSec",
      "chips",
      "layers",
      "lines",
      "placeLayer",
      "guide",
      "guideHidden",
      "upgradesOwned",
      "catUpgradesOwned",
      "blueprints",
      "feverSpot",
    ] as const) {
      expect(v[k], k).toEqual(all[k]);
    }
  });

  it("the HUD rebuilds at once when the tab changes (no empty flash), also from the chip", () => {
    const hud = createHud(rich(), stubMap(), stubSaver(), () => null);
    try {
      expect(hud.view.machines.length).toBeGreaterThan(0);
      expect(hud.view.upgrades).toEqual([]);
      hud.shopTab = "effects";
      expect(hud.view.upgrades.length).toBeGreaterThan(0);
      expect(hud.view.machines).toEqual([]);
      hud.openShopTab("achievements");
      expect(hud.view.achievements.rows.length).toBeGreaterThan(0);
    } finally {
      hud.destroy();
    }
  });

  it("does not rebuild the view while the page is hidden", () => {
    vi.useFakeTimers();
    const page = { hidden: false };
    vi.stubGlobal("document", page);
    try {
      const g = rich();
      const hud = createHud(g, stubMap(), stubSaver(), () => null);
      try {
        const before = hud.view;
        page.hidden = true;
        g.state.money = 5;
        vi.advanceTimersByTime(500);
        expect(hud.view).toBe(before);
        page.hidden = false;
        vi.advanceTimersByTime(100);
        expect(hud.view.money).toBe(5);
      } finally {
        hud.destroy();
      }
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe("createHud refresh errors", () => {
  it("an exception in one refresh is logged and the next refreshes still run", () => {
    vi.useFakeTimers();
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const g = game();
      const hud = createHud(g, stubMap(), stubSaver(), () => null);
      try {
        const rates = g.rates.bind(g);
        let broken = true;
        g.rates = () => {
          if (broken) throw new Error("boom");
          return rates();
        };
        vi.advanceTimersByTime(300);
        expect(err).toHaveBeenCalledTimes(1);
        broken = false;
        g.state.money = 4321;
        vi.advanceTimersByTime(100);
        expect(hud.view.money).toBe(4321);
      } finally {
        hud.destroy();
      }
    } finally {
      err.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("createHud shop tab", () => {
  it("opens a tab (and the phone sheet) on request, e.g. from the achievement chip", () => {
    const hud = createHud(game(), stubMap(), stubSaver(), () => null);
    try {
      expect(hud.shopTab).toBe("machines");
      expect(hud.shopOpen).toBe(false);
      hud.openShopTab("achievements");
      expect(hud.shopTab).toBe("achievements");
      expect(hud.shopOpen).toBe(true);
    } finally {
      hud.destroy();
    }
  });

  it("「はじめから」 sets the buy amount back to ×1 (a new player sees single prices)", () => {
    const hud = createHud(
      game((s) => (s.money = 1e6)),
      stubMap(),
      stubSaver(),
      () => ({
        kind: "ok",
        at: T0,
      }),
    );
    try {
      hud.setBuyAmount(100);
      hud.askReset();
      expect(hud.startOver()).toBe(true);
      expect(hud.view.buyAmount).toBe(1);
      expect(hud.view.machines.find((m) => m.id === "drill")!.buyCount).toBe(1);
    } finally {
      hud.destroy();
    }
  });

  it("buy amount changes the machine rows", () => {
    const hud = createHud(
      game((s) => (s.money = 1e6)),
      stubMap(),
      stubSaver(),
      () => null,
    );
    try {
      hud.setBuyAmount(100);
      expect(hud.view.buyAmount).toBe(100);
      expect(hud.view.machines.find((m) => m.id === "drill")!.buyCount).toBe(100);
      hud.setBuyAmount(1);
      expect(hud.view.machines.find((m) => m.id === "drill")!.buyCount).toBe(1);
    } finally {
      hud.destroy();
    }
  });

  it("rate unit switches the digger's text between /秒 and /時 (starts at /秒)", () => {
    const hud = createHud(
      game((s) => (s.money = 1e6)),
      stubMap(),
      stubSaver(),
      () => null,
    );
    const digger = () => hud.view.machines.find((m) => m.id === "digger")!.effect?.text ?? "";
    try {
      expect(hud.view.rateUnit).toBe("sec");
      expect(digger()).toMatch(/\/秒$/);
      hud.setRateUnit("hour");
      expect(hud.view.rateUnit).toBe("hour");
      expect(digger()).toMatch(/\/時$/);
    } finally {
      hud.setRateUnit("sec");
      hud.destroy();
    }
  });
});

describe("createHud toasts", () => {
  it("announces a vein, a cat find and a new cat point", () => {
    const g = game((s) => {
      s.fever.nextSpawnAt = T0 + 100;
      s.cat.nextFindAt = T0 + 100;
      s.cat.pointProgress = 0.75;
    });
    const hud = createHud(g, stubMap(), stubSaver(), () => null);
    try {
      g.advance(T0);
      g.advance(T0 + 200);
      g.feedCat();
      const texts = hud.toasts.map((x) => x.text);
      expect(texts).toContain(t("ui.fever.spawn"));
      expect(texts).toContain(t("ui.cat.found", { n: formatCount(10) }));
      expect(texts).toContain(t("ui.cat.pointGot", { n: 1 }));
    } finally {
      hud.destroy();
    }
  });
});

describe("createHud toast bursts", () => {
  const emit = (g: Game, ev: string, payload: unknown) =>
    (g as unknown as { emit(e: string, p: unknown): void }).emit(ev, payload);

  it("collapses a burst of achievements into one toast with a count and names", () => {
    const g = game();
    const hud = createHud(g, stubMap(), stubSaver(), () => null);
    try {
      const ids = g.content.achievements.slice(0, 3).map((a) => a.id);
      const names = g.content.achievements.slice(0, 3).map((a) => t(a.nameKey));
      emit(g, "achievement", ids[0]);
      expect(hud.toasts.map((x) => x.text)).toEqual([
        t("ui.achievementGot", { name: names[0]!, pct: 1 }),
      ]);
      // 特典（生産 +1%）も添える
      expect(hud.toasts[0]!.text).toBe(`実績「${names[0]}」を達成！ 生産 +1%`);
      emit(g, "achievement", ids[1]);
      emit(g, "achievement", ids[2]);
      expect(hud.toasts).toHaveLength(1);
      expect(hud.toasts[0]!.text).toBe(t("ui.achievementsGot", { n: 3, pct: 3 }));
      expect(hud.toasts[0]!.text).toBe("実績を3つ達成！ 生産 +3%");
      expect(hud.toasts[0]!.detail).toBe(
        `${names[0]}・${names[1]} ${t("ui.toast.more", { n: 1 })}`,
      );
    } finally {
      hud.destroy();
    }
  });

  it("shows at most three toasts, dropping the oldest", () => {
    const g = game();
    const hud = createHud(g, stubMap(), stubSaver(), () => null);
    try {
      for (const text of ["a", "b", "c", "d", "e"]) hud.toast(text);
      expect(hud.toasts.map((x) => x.text)).toEqual(["c", "d", "e"]);
      // 実績のまとめも数に入る
      emit(g, "achievement", g.content.achievements[0]!.id);
      expect(hud.toasts.map((x) => x.text)).toHaveLength(3);
      expect(hud.toasts.at(-1)!.kind).toBe("achievement");
    } finally {
      hud.destroy();
    }
  });
});

describe("createHud start over (Ruling AB)", () => {
  it("asks first; on confirm snapshots the old factory, starts a new game and saves it", () => {
    const order: string[] = [];
    const g = game((s) => {
      s.money = 777;
      s.depth = 120;
    });
    const saver = stubSaver({
      saveNow: vi.fn(() => void order.push(`save:${g.state.money}`)),
      snapshotNow: vi.fn(() => (order.push(`snapshot:${g.state.money}`), true)),
      keepBeforeReset: vi.fn(() => (order.push(`keep:${g.state.money}`), "ok" as const)),
    });
    // 3 時間ぶりに開いた（「おかえり」が出ている）
    g.advance(T0 + 3 * 3_600_000);
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
    try {
      expect(hud.welcome).not.toBeNull();
      expect(hud.resetConfirm).toBe(false);
      hud.askReset();
      expect(hud.resetConfirm).toBe(true);
      hud.cancelReset();
      expect(hud.resetConfirm).toBe(false);
      expect(order).toEqual([]);

      hud.askReset();
      expect(hud.startOver()).toBe(true);
      expect(order).toEqual(["keep:777", "snapshot:777", "save:0"]);
      expect(g.state.depth).toBe(0);
      expect(g.state.machines).toEqual([]);
      expect(g.state.balanceRev).toBe(BALANCE_REV);
      // 新しいゲームなので、案内も 1 段目から
      expect(g.state.guide).toEqual({ step: "dig", hidden: false, closeAt: 0 });
      expect(hud.view.guide?.line).toMatchObject({ kind: "step", index: 0 });
      expect(hud.welcome).toBeNull();
      expect(hud.resetConfirm).toBe(false);
      expect(hud.toasts.map((x) => x.text)).toContain(t("ui.reset.done"));
    } finally {
      hud.destroy();
    }
  });

  it("does nothing in a tab that gave way to another tab", () => {
    const g = game((s) => (s.money = 5));
    const saver = stubSaver();
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "otherTab" }));
    try {
      expect(hud.startOver()).toBe(false);
      expect(g.state.money).toBe(5);
      expect(saver.snapshotNow).not.toHaveBeenCalled();
      expect(saver.keepBeforeReset).not.toHaveBeenCalled();
    } finally {
      hud.destroy();
    }
  });

  it("refuses when keeping the old factory finds another tab's write (no reset, other-tab message)", () => {
    const g = game((s) => (s.money = 5));
    const saver = stubSaver({ keepBeforeReset: vi.fn(() => "otherTab" as const) });
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
    try {
      expect(hud.startOver()).toBe(false);
      expect(g.state.money).toBe(5);
      expect(saver.saveNow).not.toHaveBeenCalled();
      const texts = hud.toasts.map((x) => x.text);
      expect(texts).toContain(t("ui.otherTab"));
      expect(texts).not.toContain(t("ui.reset.done"));
      expect(hud.hasBeforeReset).toBe(false);
    } finally {
      hud.destroy();
    }
  });

  it("refuses when the old factory cannot be kept (storage failure)", () => {
    const g = game((s) => (s.money = 5));
    const saver = stubSaver({ keepBeforeReset: vi.fn(() => "failed" as const) });
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
    try {
      expect(hud.startOver()).toBe(false);
      expect(g.state.money).toBe(5);
      expect(hud.toasts.map((x) => x.text)).toContain(t("ui.reset.keepFailed"));
    } finally {
      hud.destroy();
    }
  });
});

describe("createHud start over keeps a further-along earlier factory (Ruling AC)", () => {
  it("the confirm says the earlier factory stays kept; the reset still happens", () => {
    const earlier = newGame(T0);
    earlier.earnedAllTime = 1e6;
    const g = game((s) => (s.earnedAllTime = 50));
    const saver = stubSaver({ keepBeforeReset: vi.fn(() => "keptEarlier" as const) });
    saver.setSlot(earlier);
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
    try {
      hud.askReset();
      expect(hud.resetKeepsEarlier).toBe(true);
      expect(hud.startOver()).toBe(true);
      expect(g.state.earnedAllTime).toBe(0);
      expect(hud.hasBeforeReset).toBe(true);
      expect(hud.toasts.map((x) => x.text)).toContain(t("ui.reset.done"));
    } finally {
      hud.destroy();
    }
  });

  it("the confirm uses the normal text when the current factory is further along or no slot exists", () => {
    const behind = newGame(T0);
    behind.earnedAllTime = 10;
    for (const slot of [behind, null]) {
      const g = game((s) => (s.earnedAllTime = 500));
      const saver = stubSaver();
      saver.setSlot(slot);
      const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
      try {
        hud.askReset();
        expect(hud.resetKeepsEarlier).toBe(false);
      } finally {
        hud.destroy();
      }
    }
  });
});

describe("createHud restore the factory from before the reset", () => {
  it("offers it only when the slot exists; restoring snapshots, replaces, saves and keeps the slot", () => {
    const order: string[] = [];
    const g = game((s) => (s.money = 4321));
    let setSlot: (s: ReturnType<typeof newGame>) => void = () => {};
    const saver = stubSaver({
      saveNow: vi.fn(() => void order.push(`save:${g.state.money}`)),
      snapshotNow: vi.fn(() => (order.push(`snapshot:${g.state.money}`), true)),
      keepBeforeReset: vi.fn(() => {
        setSlot(structuredClone(g.state));
        return "ok" as const;
      }),
    });
    setSlot = (s) => saver.setSlot(s);
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
    try {
      expect(hud.hasBeforeReset).toBe(false);
      expect(hud.startOver()).toBe(true);
      expect(g.state.money).toBe(0);
      expect(hud.hasBeforeReset).toBe(true);
      order.length = 0;

      hud.askRestore();
      expect(hud.restoreConfirm).toBe(true);
      hud.cancelRestore();
      expect(hud.restoreConfirm).toBe(false);
      expect(g.state.money).toBe(0);

      hud.askRestore();
      expect(hud.restoreBeforeReset()).toBe(true);
      expect(g.state.money).toBe(4321);
      // 置き換える前（新しいゲーム）をスナップショットに残してから戻し、本体に書く
      expect(order).toEqual(["snapshot:0", "save:4321"]);
      expect(hud.restoreConfirm).toBe(false);
      expect(hud.toasts.map((x) => x.text)).toContain(t("ui.restore.done"));
      // 戻しても取っておく（もう一度戻せる）
      expect(hud.hasBeforeReset).toBe(true);
      expect(saver.beforeReset()?.state.money).toBe(4321);
    } finally {
      hud.destroy();
    }
  });

  it("sees a slot left by an earlier visit", () => {
    const saver = stubSaver();
    const old = newGame(T0);
    old.money = 12;
    saver.setSlot(old);
    const hud = createHud(game(), stubMap(), saver, () => null);
    try {
      expect(hud.hasBeforeReset).toBe(true);
    } finally {
      hud.destroy();
    }
  });

  it("does not restore in a tab that gave way (before or during the snapshot)", () => {
    const old = newGame(T0);
    old.money = 12;
    for (const [status, snap] of [
      [{ kind: "otherTab" } as SaveStatus, true],
      [{ kind: "ok", at: T0 } as SaveStatus, false],
    ] as const) {
      const g = game((s) => (s.money = 3));
      const saver = stubSaver({ snapshotNow: vi.fn(() => snap) });
      saver.setSlot(old);
      const hud = createHud(g, stubMap(), saver, () => status);
      try {
        expect(hud.restoreBeforeReset()).toBe(false);
        expect(g.state.money).toBe(3);
        expect(saver.saveNow).not.toHaveBeenCalled();
      } finally {
        hud.destroy();
      }
    }
  });
});

describe("createHud balance notice (Ruling AB)", () => {
  it("shows once for a save from before the rebalance; dismissing marks and saves it", () => {
    const g = game((s) => (s.balanceRev = 0));
    const saver = stubSaver();
    const hud = createHud(g, stubMap(), saver, () => null);
    try {
      expect(hud.balanceNotice).toBe(true);
      hud.dismissBalanceNotice();
      expect(hud.balanceNotice).toBe(false);
      expect(g.state.balanceRev).toBe(BALANCE_REV);
      expect(saver.saveNow).toHaveBeenCalledTimes(1);
      hud.refresh();
      expect(hud.balanceNotice).toBe(false);
    } finally {
      hud.destroy();
    }
  });

  it("does not show for a current save, and the notice's start-over button opens the confirm", () => {
    const fresh = createHud(game(), stubMap(), stubSaver(), () => null);
    expect(fresh.balanceNotice).toBe(false);
    fresh.destroy();

    const g = game((s) => (s.balanceRev = 0));
    const hud = createHud(g, stubMap(), stubSaver(), () => null);
    try {
      hud.askReset();
      // 印をつけてから確認を出す（やめても、もう出さない）
      expect(hud.balanceNotice).toBe(false);
      expect(hud.resetConfirm).toBe(true);
      expect(g.state.balanceRev).toBe(BALANCE_REV);
    } finally {
      hud.destroy();
    }
  });

  it("shows again after importing a save from before the rebalance", () => {
    const g = game();
    const hud = createHud(g, stubMap(), stubSaver(), () => ({
      kind: "ok",
      at: T0,
    }));
    try {
      const old = newGame(T0);
      old.balanceRev = 0;
      expect(hud.importSave(toShareText(old, T0)).ok).toBe(true);
      expect(hud.balanceNotice).toBe(true);
    } finally {
      hud.destroy();
    }
  });
});

describe("createHud relocate", () => {
  it("takes a snapshot before relocating and saves right after", () => {
    const order: string[] = [];
    const g = game((s) => (s.earnedAllTime = BALANCE.blueprintDivisor));
    g.on("change", () => order.push("change"));
    const saver = stubSaver({
      saveNow: vi.fn(() => void order.push(`save:${g.state.stats.relocations}`)),
      snapshotNow: vi.fn(() => (order.push(`snapshot:${g.state.stats.relocations}`), true)),
    });
    const hud = createHud(g, stubMap(), saver, () => null);
    try {
      expect(hud.relocate()).toBe(1);
      expect(order[0]).toBe("snapshot:0");
      expect(order.at(-1)).toBe("save:1");
      expect(g.state.stats.relocations).toBe(1);
    } finally {
      hud.destroy();
    }
  });
});

describe("createHud import", () => {
  it("validates before applying and leaves state unchanged on failure", () => {
    const g = game((s) => (s.money = 10));
    const snapshotNow = vi.fn(() => (expect(g.state.money).toBe(10), true)); // 差し替える前の状態を残す
    const saver = stubSaver({ snapshotNow });
    const status: SaveStatus = { kind: "ok", at: T0 };
    const hud = createHud(g, stubMap(), saver, () => status);
    try {
      const before = g.state;
      const bad = hud.importSave("not a save");
      expect(bad.ok).toBe(false);
      expect(g.state).toBe(before);
      expect(saver.saveNow).not.toHaveBeenCalled();

      const other = newGame(T0);
      other.money = 777;
      expect(hud.importSave(toShareText(other, T0)).ok).toBe(true);
      expect(g.state.money).toBe(777);
      expect(hud.view.money).toBe(777);
      expect(saver.saveNow).toHaveBeenCalledOnce();
      expect(snapshotNow).toHaveBeenCalledOnce();
    } finally {
      hud.destroy();
    }
  });

  it("refuses to import when the snapshot before it finds another tab's write", () => {
    const g = game((s) => (s.money = 3));
    const saver = stubSaver({ snapshotNow: vi.fn(() => false) });
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
    try {
      const other = newGame(T0);
      other.money = 777;
      const r = hud.importSave(toShareText(other, T0));
      expect(r).toEqual({ ok: false, message: t("ui.otherTab") });
      expect(g.state.money).toBe(3);
      expect(saver.saveNow).not.toHaveBeenCalled();
    } finally {
      hud.destroy();
    }
  });

  it("refuses to import while another tab owns the save", () => {
    const g = game();
    const hud = createHud(g, stubMap(), stubSaver(), () => ({
      kind: "otherTab",
    }));
    try {
      expect(hud.canSave).toBe(false);
      const r = hud.importSave(toShareText(newGame(T0), T0));
      expect(r.ok).toBe(false);
      // 書き出しはできる（このタブの進み具合を持ち出せるように）
      expect(hud.exportText().length).toBeGreaterThan(0);
    } finally {
      hud.destroy();
    }
  });
});

describe("createHud handoff from the old site", () => {
  const earned = (n: number) => {
    const s = newGame(T0);
    s.earnedAllTime = n;
    s.money = n;
    return s;
  };

  it("loads straight away when this browser had no save", () => {
    const g = game();
    const saver = stubSaver();
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
    try {
      hud.offerHandoff(toShareText(earned(500), T0), null);
      expect(hud.incomingSave).toBeNull();
      expect(g.state.earnedAllTime).toBe(500);
      expect(saver.saveNow).toHaveBeenCalledOnce();
      expect(hud.toasts.at(-1)?.text).toBe(t("ui.handoff.done"));
    } finally {
      hud.destroy();
    }
  });

  it("never overwrites an existing save without asking, and keeps it on decline", () => {
    const g = game((s) => (s.earnedAllTime = 900));
    const saver = stubSaver();
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
    try {
      hud.offerHandoff(toShareText(earned(500), T0 + 5), T0 + 9);
      expect(hud.incomingSave).toMatchObject({
        incoming: { earned: 500, savedAt: T0 + 5 },
        local: { earned: 900, savedAt: T0 + 9 },
      });
      expect(g.state.earnedAllTime).toBe(900);
      expect(saver.saveNow).not.toHaveBeenCalled();
      expect(saver.snapshotNow).not.toHaveBeenCalled();

      hud.declineHandoff();
      expect(hud.incomingSave).toBeNull();
      expect(g.state.earnedAllTime).toBe(900);
      expect(saver.saveNow).not.toHaveBeenCalled();
      expect(hud.toasts.at(-1)?.text).toBe(t("ui.handoff.kept"));
    } finally {
      hud.destroy();
    }
  });

  it("loads the incoming save on accept, keeping the current one in a snapshot first", () => {
    const g = game((s) => (s.earnedAllTime = 100));
    const snapshotNow = vi.fn(() => (expect(g.state.earnedAllTime).toBe(100), true));
    const saver = stubSaver({ snapshotNow });
    const hud = createHud(g, stubMap(), saver, () => ({ kind: "ok", at: T0 }));
    try {
      hud.offerHandoff(toShareText(earned(5_000), T0), T0);
      expect(hud.acceptHandoff()).toBe(true);
      expect(hud.incomingSave).toBeNull();
      expect(g.state.earnedAllTime).toBe(5_000);
      expect(snapshotNow).toHaveBeenCalledOnce();
      expect(saver.saveNow).toHaveBeenCalledOnce();
      expect(hud.welcome).toBeNull();
    } finally {
      hud.destroy();
    }
  });

  it("checks the incoming save like any import and shows no dialog when it fails", () => {
    const g = game((s) => (s.earnedAllTime = 100));
    const hud = createHud(g, stubMap(), stubSaver(), () => ({ kind: "ok", at: T0 }));
    try {
      hud.offerHandoff('{"app":"something-else"}', T0);
      expect(hud.incomingSave).toBeNull();
      expect(g.state.earnedAllTime).toBe(100);
      expect(hud.toasts.at(-1)?.text).toBe(
        t("ui.handoff.error", { reason: t("ui.import.reason.app") }),
      );
    } finally {
      hud.destroy();
    }
  });

  it("does not load while another tab owns the save", () => {
    const g = game((s) => (s.earnedAllTime = 100));
    const hud = createHud(g, stubMap(), stubSaver(), () => ({ kind: "otherTab" }));
    try {
      hud.offerHandoff(toShareText(earned(5_000), T0), T0);
      expect(hud.acceptHandoff()).toBe(false);
      expect(g.state.earnedAllTime).toBe(100);
      expect(hud.toasts.at(-1)?.text).toBe(t("ui.otherTab"));
    } finally {
      hud.destroy();
    }
  });
});

describe("first-play guide in the HUD", () => {
  it("shows the current step with its target, and nothing once hidden or finished", () => {
    const v = buildView(game());
    expect(v.guide).toEqual({
      line: { kind: "step", index: 0, total: 8, id: "dig" },
      target: { kind: "dig" },
    });
    expect(v.guideHidden).toBe(false);

    const hidden = buildView(game((s) => (s.guide.hidden = true)));
    expect(hidden.guide).toBeNull();
    expect(hidden.guideHidden).toBe(true);

    // 終わった案内は「ガイドを表示」でも出せないので、隠しているとは数えない
    const done = buildView(
      game((s) => (s.guide = { step: GUIDE_FINISHED, hidden: true, closeAt: 0 })),
    );
    expect(done.guide).toBeNull();
    expect(done.guideHidden).toBe(false);
  });

  it("words each line in short Japanese with a counter, for desktop and phone", () => {
    const step = (index: number, id: string) => ({ kind: "step" as const, index, total: 8, id });
    expect(guideText(step(0, "dig"), false, CONTENT)).toEqual({
      label: "次にやること 1/8",
      text: "掘削面をクリックして掘ろう（Space でも）",
    });
    expect(guideText(step(0, "dig"), false, CONTENT).text.length).toBeLessThanOrEqual(24);
    expect(guideText(step(0, "dig"), true, CONTENT).text).toBe("掘削面をタップして掘ろう");
    expect(guideText(step(1, "drill"), false, CONTENT).text).toBe(
      "右のショップで採掘ドリルを買おう",
    );
    expect(guideText(step(1, "drill"), true, CONTENT).text).toBe(
      "下のショップで採掘ドリルを買おう",
    );
    expect(guideText(step(6, "bedrock"), false, CONTENT).text).toContain("50 m");
    expect(guideText({ kind: "closing" }, false, CONTENT)).toEqual({
      label: null,
      text: "あとは自由に。放置しても工場は動きます",
    });
    for (const id of ["belt", "depot", "feed", "digger", "smelter"]) {
      const { text } = guideText(step(2, id), false, CONTENT);
      expect(text).not.toContain("ui.guide");
      expect(text.length).toBeLessThanOrEqual(24);
    }
  });

  it("hides and shows the guide, saving each time", () => {
    const g = game();
    const saver = stubSaver();
    const hud = createHud(g, stubMap(), saver, () => null);
    try {
      hud.hideGuide();
      expect(g.state.guide.hidden).toBe(true);
      expect(hud.view.guide).toBeNull();
      expect(hud.view.guideHidden).toBe(true);
      expect(saver.saveNow).toHaveBeenCalledTimes(1);
      hud.showGuide();
      expect(g.state.guide.hidden).toBe(false);
      expect(hud.view.guide).not.toBeNull();
      expect(saver.saveNow).toHaveBeenCalledTimes(2);
      // 締めの一行を×で閉じたら終わり
      g.state.guide = { step: GUIDE_END, hidden: false, closeAt: Number.MAX_SAFE_INTEGER };
      hud.hideGuide();
      expect(g.state.guide.step).toBe(GUIDE_FINISHED);
    } finally {
      hud.destroy();
    }
  });

  it("finds the dig face on screen, to keep the guide off it", () => {
    const g = game();
    const f = faceOnScreen(g.state, CONTENT, { x: 448, y: 400, zoom: 2, viewW: 1000, viewH: 800 });
    // 掘削面は世界の (0, 320)–(192, 416)
    expect(f).toEqual({ x: 500 - 448 * 2, y: 400 - 80 * 2, w: 384, h: 192 });
    expect(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 5, h: 5 })).toBe(true);
    expect(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 })).toBe(false);
    expect(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 11, w: 5, h: 5 })).toBe(false);
  });
});

describe("createHud keyboard", () => {
  it("digs once per Space press and zooms with + and −, and stops listening after destroy", () => {
    const handlers = new Set<(e: KeyboardEvent) => void>();
    vi.stubGlobal("document", {
      hidden: false,
      activeElement: null,
      addEventListener: (_: string, h: (e: KeyboardEvent) => void) => handlers.add(h),
      removeEventListener: (_: string, h: (e: KeyboardEvent) => void) => handlers.delete(h),
    });
    try {
      const g = new Game({ content: CONTENT, state: newGame(T0) });
      const zoomBy = vi.fn();
      const map = { ...stubMap(), zoomBy };
      const hud = createHud(g, map, stubSaver(), () => null);
      const press = (key: string, repeat = false) => {
        const e = {
          key,
          repeat,
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          preventDefault: vi.fn(),
        };
        for (const h of handlers) h(e as unknown as KeyboardEvent);
        return e;
      };
      const before = g.state.stats.clicks;
      expect(press(" ").preventDefault).toHaveBeenCalled();
      press(" ", true);
      expect(g.state.stats.clicks).toBe(before + 1);
      expect(hud.view.money).toBe(g.state.money);
      press("+");
      press("-");
      expect(zoomBy).toHaveBeenNthCalledWith(1, 1.25);
      expect(zoomBy).toHaveBeenNthCalledWith(2, 1 / 1.25);
      hud.destroy();
      expect(handlers.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("the guide pill moves below the dig face instead of vanishing (play-test)", () => {
  const box = { x: 16, y: 100, w: 400, h: 40 };
  it("stays where it is when it does not cover the face", () => {
    expect(guideShift(box, { x: 500, y: 0, w: 100, h: 100 }, 800)).toBe(0);
  });
  it("moves just below the face when it would cover it", () => {
    expect(guideShift(box, { x: 0, y: 60, w: 200, h: 120 }, 800)).toBe(60 + 120 + 8 - 100);
  });
  it("hides only when there is no room below the face", () => {
    expect(guideShift(box, { x: 0, y: 60, w: 200, h: 700 }, 800)).toBeNull();
  });
});

describe("guide review rows", () => {
  it("uses the same words as the pill and marks the current step", () => {
    const s = newGame(0);
    const rows = guideReviewRows(s, CONTENT, false);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatchObject({ n: "1/8", state: "current" });
    expect(rows[0]!.text).toContain("掘削面をクリックして掘ろう");
    expect(guideReviewRows(s, CONTENT, true)[0]!.text).toContain("タップ");
    expect(rows.slice(1).every((r) => r.state === "todo")).toBe(true);
  });
});
