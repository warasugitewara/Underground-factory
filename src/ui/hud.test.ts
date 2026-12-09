import { describe, it, expect, vi } from "vite-plus/test";
import { BALANCE, CONTENT, t } from "../content";
import { machineCost } from "../core/actions";
import { Game } from "../core/game";
import { newGame } from "../core/state";
import type { MapView } from "../render/map-view";
import type { SaveStatus } from "../save/autosave";
import { toShareText } from "../save/transfer";
import { bottleneckText, buildView, clock, createHud, formatCount } from "./hud.svelte";

const T0 = 1_000_000;
const game = (mut?: (s: ReturnType<typeof newGame>) => void) => {
  const s = newGame(T0);
  mut?.(s);
  return new Game({ content: CONTENT, state: s, rng: () => 0.5 });
};

const def = (id: string) => CONTENT.machines.find((m) => m.id === id)!;

const stubMap = (): MapView => ({
  camera: () => ({ x: 0, y: 0, zoom: 1 }),
  jumpToDepth: vi.fn(),
  jumpToFrontier: vi.fn(),
  zoomBy: vi.fn(),
  onCameraChange: () => () => {},
  onMachineHover: () => () => {},
  setInsetRight: vi.fn(),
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
    const open = CONTENT.machines.filter((m) => !m.unlock.depth && !m.unlock.machine);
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
    const hud = createHud(g, stubMap(), { saveNow: vi.fn() }, () => null);
    try {
      expect(hud.welcome?.elapsedMs).toBe(3_600_000);
      expect(g.takeOfflineReport()).toBeNull();
    } finally {
      hud.destroy();
    }
  });

  it("shows the welcome for a gap that happens after creation", () => {
    const g = game();
    const hud = createHud(g, stubMap(), { saveNow: vi.fn() }, () => null);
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

describe("createHud import", () => {
  it("validates before applying and leaves state unchanged on failure", () => {
    const g = game((s) => (s.money = 10));
    const saver = { saveNow: vi.fn() };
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
    } finally {
      hud.destroy();
    }
  });

  it("refuses to import while another tab owns the save", () => {
    const g = game();
    const hud = createHud(g, stubMap(), { saveNow: vi.fn() }, () => ({ kind: "otherTab" }));
    try {
      expect(hud.canSave).toBe(false);
      const r = hud.importSave(toShareText(newGame(T0), T0));
      expect(r.ok).toBe(false);
    } finally {
      hud.destroy();
    }
  });
});
