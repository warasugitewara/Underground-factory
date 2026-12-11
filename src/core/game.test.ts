import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { machineCost } from "./actions";
import { Game } from "./game";
import type { OfflineReport } from "./offline";
import { newGame } from "./state";

const T0 = 1_000_000;
const rng = () => 0.5;
const FIRST = CONTENT.layers[0]!;
const SECOND = CONTENT.layers[1]!;

function make(mut?: (s: ReturnType<typeof newGame>) => void) {
  const state = newGame(T0);
  mut?.(state);
  return new Game({ content: CONTENT, state, rng });
}

function record(game: Game, ev: string) {
  const got: unknown[] = [];
  game.on(ev, (p) => got.push(p));
  return got;
}

describe("Game.advance", () => {
  it("routes long frame gaps through offline", () => {
    const game = make((s) => {
      s.fever.nextSpawnAt = T0 + 1_000; // 普通のティックなら出てしまう時刻
    });
    const offline = record(game, "offline");
    const spawns = record(game, "feverSpawn");
    game.advance(T0);
    game.advance(T0 + 60_000);
    expect(offline).toHaveLength(1);
    expect((offline[0] as OfflineReport).elapsedMs).toBe(60_000);
    const expectedMood = 100 - (BALANCE.catMoodDecayPerHour * 60_000) / 3_600_000;
    expect(game.state.cat.mood).toBeCloseTo(expectedMood, 9);
    expect(game.state.fever.spot).toBeNull();
    expect(spawns).toHaveLength(0);
    expect(game.state.now).toBe(T0 + 60_000);
  });

  it("runs fixed 100ms ticks for normal frames", () => {
    const game = make();
    const changes = record(game, "change");
    let calls = 0;
    for (let t = T0; t < T0 + 1_000; t += 16) {
      game.advance(t);
      calls++;
    }
    game.advance(T0 + 1_000);
    calls++;
    expect(game.state.stats.playMs).toBe(1_000); // 100ms × 10回
    expect(game.state.now).toBe(T0 + 1_000);
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.length).toBeLessThanOrEqual(calls);
  });

  it("emits change at most once per advance even with many ticks", () => {
    const game = make();
    const changes = record(game, "change");
    game.advance(T0);
    game.advance(T0 + 5_000); // 50 ticks
    expect(game.state.stats.playMs).toBe(5_000);
    expect(changes).toHaveLength(1);
  });

  it("treats the first frame as elapsed since savedAt and ignores negative dt", () => {
    const game = make((s) => {
      s.savedAt = T0 - 300;
    });
    game.advance(T0);
    expect(game.state.stats.playMs).toBe(300);
    game.advance(T0 - 10_000);
    expect(game.state.stats.playMs).toBe(300);
  });

  it("keeps savedAt in step with game time so a reload credits only the time away", () => {
    const game = make();
    game.advance(T0);
    game.advance(T0 + 1_000);
    expect(game.state.savedAt).toBe(game.state.now);
  });

  it("emits feverSpawn when a vein appears during ticks", () => {
    const game = make((s) => {
      s.fever.nextSpawnAt = T0 + 200;
    });
    const spawns = record(game, "feverSpawn");
    game.advance(T0);
    game.advance(T0 + 300);
    expect(spawns).toHaveLength(1);
    expect(game.state.fever.spot).not.toBeNull();
  });

  it("spawns veins inside the view hint it was given", () => {
    const game = make((s) => {
      s.fever.nextSpawnAt = T0 + 200;
      s.depth = 10;
    });
    game.setViewHint(() => ({
      u0: 0.6,
      u1: 0.7,
      layers: [{ layer: "topsoil", v0: 0.1, v1: 0.2 }],
    }));
    game.advance(T0);
    game.advance(T0 + 300);
    const sp = game.state.fever.spot!;
    expect(sp.layer).toBe("topsoil");
    expect(sp.u).toBeGreaterThanOrEqual(0.6);
    expect(sp.u).toBeLessThanOrEqual(0.7);
    expect(sp.v).toBeGreaterThanOrEqual(0.1);
    expect(sp.v).toBeLessThanOrEqual(0.2);
  });

  it("emits catFind with the amount when the happy cat brings something", () => {
    const game = make((s) => {
      s.cat.nextFindAt = T0 + 200;
    });
    const finds = record(game, "catFind");
    game.advance(T0);
    game.advance(T0 + 300);
    expect(finds).toEqual([10]);
    expect(game.state.money).toBe(10);
  });

  it("emits catPoints when feeding completes a point", () => {
    const game = make((s) => {
      s.cat.pointProgress = 0.75;
    });
    const got = record(game, "catPoints");
    expect(game.feedCat()).toBe(true);
    expect(got).toEqual([1]);
    expect(game.state.cat.points).toBe(1);
  });

  it("emits achievement ids found during ticks", () => {
    const game = make((s) => {
      s.stats.clicks = 1;
    });
    const got = record(game, "achievement");
    game.advance(T0);
    game.advance(T0 + 100);
    expect(got).toContain("clicks-1");
  });

  it("emits layerUnlocked for layers crossed while offline", () => {
    const game = make((s) => {
      s.money = 1e9;
    });
    for (let i = 0; i < 20; i++) game.buyMachine("digger", "frontier");
    game.state.depth = FIRST.endDepth - 1e-3;
    const got = record(game, "layerUnlocked");
    game.advance(T0);
    game.advance(T0 + 3_600_000);
    expect(got).toContain(SECOND.id);
  });
});

describe("Game actions", () => {
  it("emits layerUnlocked when a click crosses a boundary", () => {
    const game = make((s) => {
      s.depth = FIRST.endDepth - 1e-6;
    });
    const layers = record(game, "layerUnlocked");
    const clicks = record(game, "click");
    const changes = record(game, "change");
    const r = game.click();
    expect(r.newLayers).toEqual([SECOND.id]);
    expect(layers).toEqual([SECOND.id]);
    expect(clicks).toEqual([r]);
    expect(changes).toHaveLength(1);
  });

  it("emits 'click' exactly once with the same ClickResult object it returns", () => {
    const game = make();
    const clicks = record(game, "click");
    const r1 = game.click();
    expect(clicks).toHaveLength(1);
    expect(clicks[0]).toBe(r1); // 同一オブジェクト（描画側が同一性で重複を除く）
    const r2 = game.click();
    expect(clicks).toHaveLength(2);
    expect(clicks[1]).toBe(r2);
    expect(r2).not.toBe(r1);
  });

  it("rates() is cached until state changes", () => {
    const game = make((s) => {
      s.money = machineCost(
        CONTENT.machines.find((m) => m.id === "drill")!,
        0,
      );
    });
    const a = game.rates();
    expect(game.rates()).toBe(a);
    expect(game.buyMachine("drill", "topsoil")).toBe(true);
    const b = game.rates();
    expect(b).not.toBe(a);
    expect(game.rates()).toBe(b);
    game.advance(T0);
    game.advance(T0 + 100);
    expect(game.rates()).not.toBe(b);
  });

  it("buyMachines buys them all as one change", () => {
    const game = make((s) => {
      s.money = 1e6;
    });
    const changes = record(game, "change");
    expect(game.buyMachines("drill", "topsoil", 10)).toBe(10);
    expect(game.state.machines.filter((m) => m.type === "drill")).toHaveLength(10);
    expect(changes).toHaveLength(1);
  });

  it("failed purchases change nothing and emit nothing", () => {
    const game = make();
    const changes = record(game, "change");
    const a = game.rates();
    expect(game.buyMachine("drill", "topsoil")).toBe(false);
    expect(game.buyMachines("drill", "topsoil", 10)).toBe(0);
    expect(game.buyUpgrade("drill-1")).toBe(false);
    expect(game.levelMachine("drill")).toBe(false);
    expect(game.buyCatUpgrade("cat-bonus-1")).toBe(false);
    expect(game.buyBlueprintUpgrade("bp-global")).toBe(false);
    expect(game.relocate()).toBe(0);
    expect(game.claimFever()).toBeNull();
    expect(changes).toHaveLength(0);
    expect(game.rates()).toBe(a);
  });

  it("wraps purchases, feeding, fever claims and relocation", () => {
    const game = make((s) => {
      s.money = 1e6;
      s.cat.points = 100;
      s.cat.mood = 10;
      s.earnedAllTime = BALANCE.blueprintDivisor * 8; // cbrt(8) = 設計図2枚
      s.fever.spot = { layer: "topsoil", u: 0.5, v: 0.5, expiresAt: T0 + 10_000 };
    });
    const changes = record(game, "change");
    expect(game.buyMachine("drill", "topsoil")).toBe(true);
    expect(game.buyUpgrade("drill-1")).toBe(true);
    expect(game.levelMachine("drill")).toBe(true);
    expect(game.buyCatUpgrade("cat-bonus-1")).toBe(true);
    expect(game.feedCat()).toBe(true);
    expect(game.state.cat.mood).toBe(10 + BALANCE.catFeedMood);
    expect(game.feedCat()).toBe(false); // クールダウン中
    expect(game.claimFever()?.kind).toBe("drillRush"); // rng 0.5 → drillRush
    expect(game.relocate()).toBe(2);
    expect(game.buyBlueprintUpgrade("bp-global")).toBe(true);
    expect(changes).toHaveLength(8);
  });

  it("replaceState swaps the state, invalidates rates and emits change", () => {
    const game = make();
    const a = game.rates();
    const changes = record(game, "change");
    const next = newGame(T0);
    next.money = 42;
    game.replaceState(next);
    expect(game.state).toBe(next);
    expect(game.rates()).not.toBe(a);
    expect(changes).toHaveLength(1);
  });

  it("replaceState rebases an old import to now, so it earns no offline time", () => {
    const NOW = 1_800_000_000_000; // 実時刻ほどの大きさ
    const game = new Game({ content: CONTENT, state: newGame(NOW), rng });
    game.advance(NOW);
    game.advance(NOW + 2_000);
    const oldNow = NOW - 30 * 86_400_000; // 30日前に書き出したセーブ
    const next = newGame(oldNow);
    next.cat.lastFedAt = oldNow - 60_000;
    next.fever.nextSpawnAt = oldNow + 1_000_000;
    next.cat.nextFindAt = oldNow + 700_000;
    next.fever.spot = { layer: FIRST.id, u: 0.5, v: 0.5, expiresAt: oldNow + 5_000 };
    next.fever.active = [{ kind: "frenzy", endsAt: oldNow + 30_000 }];
    next.fever.specials = [{ stage: "mine", mul: 2, endsAt: oldNow + 20_000 }];
    const offline = record(game, "offline");
    game.replaceState(next);
    const s = game.state;
    expect(s.now).toBe(NOW + 2_000);
    expect(s.savedAt).toBe(s.now);
    expect(s.now - s.cat.lastFedAt).toBe(60_000); // クールダウンの残りは変わらない
    expect(s.fever.nextSpawnAt - s.now).toBe(1_000_000);
    expect(s.fever.spot!.expiresAt - s.now).toBe(5_000);
    expect(s.fever.active[0]!.endsAt - s.now).toBe(30_000);
    expect(s.fever.specials[0]!.endsAt - s.now).toBe(20_000);
    expect(s.cat.nextFindAt - s.now).toBe(700_000);
    game.advance(NOW + 2_100);
    expect(offline).toHaveLength(0);
    expect(s.stats.playMs).toBe(100);
  });

  it("replaceState keeps 'never fed' as never fed", () => {
    const game = make();
    game.advance(T0 + 50);
    const next = newGame(T0 - 1e9);
    game.replaceState(next);
    expect(game.state.cat.lastFedAt).toBe(0);
  });

  it("keeps the last offline report until taken", () => {
    const game = make();
    game.advance(T0);
    game.advance(T0 + 600_000); // 誰も 'offline' を聞いていない
    const r = game.takeOfflineReport();
    expect(r?.elapsedMs).toBe(600_000);
    expect(game.takeOfflineReport()).toBeNull();
  });

  it("on() returns an unsubscribe function and accepts any event name", () => {
    const game = make();
    const got: unknown[] = [];
    const off = game.on("change", (p) => got.push(p));
    const offTick = game.on("tick", () => {});
    game.feedCat();
    off();
    offTick();
    game.state.cat.lastFedAt = 0;
    game.feedCat();
    expect(got).toHaveLength(1);
  });

  it("uses a deterministic default rng seeded from state.now", () => {
    const run = () => {
      const s = newGame(T0);
      s.fever.nextSpawnAt = T0;
      const g = new Game({ content: CONTENT, state: s });
      g.advance(T0);
      g.advance(T0 + 100);
      return g.state.fever.spot;
    };
    const a = run();
    expect(a).not.toBeNull();
    expect(run()).toEqual(a);
  });
});
