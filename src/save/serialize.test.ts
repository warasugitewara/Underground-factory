import { describe, it, expect } from "vite-plus/test";
import { checksum, decode, encode } from "./serialize";
import { BALANCE } from "../content";
import { migrate } from "./migrations";
import { newGame } from "../core/state";
import { SAVE_VERSION } from "../core/types";

describe("serialize", () => {
  it("encode/decode round-trips a game", () => {
    const s = newGame(1000);
    s.money = 12345.5;
    s.achievements = ["はじめの一歩"];
    s.machineLevels = { drill: 3 };
    s.machines = [{ id: 1, type: "drill", layer: "surface", slot: 0 }];
    const r = decode(encode(s, 5000));
    expect(r).toEqual({ ok: true, state: s, savedAt: 5000, tab: null });
  });

  it("detects checksum tampering", () => {
    const env = JSON.parse(encode(newGame(1), 1));
    env.data = env.data.replace('"money":0', '"money":9');
    expect(decode(JSON.stringify(env))).toEqual({ ok: false, reason: "checksum" });
  });

  it("rejects a newer save version", () => {
    const env = JSON.parse(encode(newGame(1), 1));
    env.v = SAVE_VERSION + 1;
    expect(decode(JSON.stringify(env))).toEqual({ ok: false, reason: "version" });
  });

  it("rejects wrong app and unparsable text", () => {
    expect(decode("")).toEqual({ ok: false, reason: "parse" });
    expect(decode("null")).toEqual({ ok: false, reason: "parse" });
    expect(decode('{"app":"x"}')).toEqual({ ok: false, reason: "app" });
  });

  it("rejects bad shape even with a valid checksum", () => {
    const base = newGame(1) as unknown as Record<string, unknown>;
    const mk = (mut: (o: Record<string, unknown>) => void) => {
      const o = structuredClone(base);
      mut(o);
      return encode(o as never, 1);
    };
    const cases = [
      mk((o) => delete o.money),
      mk((o) => (o.money = "1")),
      mk((o) => (o.money = null)),
      mk((o) => (o.machines = {})),
      mk((o) => (o.machines = [{ id: 1 }])),
      mk((o) => (o.cat = null)),
      mk((o) => ((o.cat as Record<string, unknown>).upgrades = "x")),
      mk((o) => (o.fever = { nextSpawnAt: 1, spot: 3, active: [] })),
      mk((o) => (o.upgrades = [1])),
      mk((o) => (o.machineLevels = { a: "x" })),
      mk((o) => (o.stats = [])),
      mk((o) => (o.machines = [{ id: -1, type: "a", layer: "surface", slot: 0 }])),
      mk((o) => (o.machines = [{ id: 1, type: "a", layer: "surface", slot: 1.5 }])),
      mk((o) => ((o.cat as Record<string, unknown>).nextFindAt = "x")),
    ];
    for (const c of cases) expect(decode(c)).toEqual({ ok: false, reason: "shape" });
  });

  it("accepts a fever spot", () => {
    const s = newGame(1);
    s.fever.spot = { layer: "surface", u: 0.1, v: 0.2, expiresAt: 5 };
    s.fever.active = [{ kind: "lucky", endsAt: 9 }];
    expect(decode(encode(s, 1))).toEqual({ ok: true, state: s, savedAt: 1, tab: null });
  });

  it("migrate applies steps in order from the old version", () => {
    const table = {
      1: (r: { n: number }) => ({ ...r, n: r.n + 1 }),
      2: (r: { n: number }) => ({ ...r, n: r.n * 10 }),
    };
    expect(migrate({ n: 1 }, 1, 3, table)).toEqual({ n: 20 });
    expect(migrate({ n: 1 }, 2, 3, table)).toEqual({ n: 10 });
    expect(migrate({ n: 1 }, 3, 3, table)).toEqual({ n: 1 });
  });
  it("records the writer tab and returns it with savedAt", () => {
    const r = decode(encode(newGame(1), 42, "tab-a"));
    expect(r.ok && r.savedAt).toBe(42);
    expect(r.ok && r.tab).toBe("tab-a");
  });

  it("migrates a version 1 save: the cat's first find is scheduled from the save's clock", () => {
    const s = newGame(10_000) as unknown as { cat: Record<string, unknown>; version: number };
    delete s.cat.nextFindAt;
    s.version = 1;
    const data = JSON.stringify(s);
    const env = { app: "underground-factory", v: 1, savedAt: 10_000, sum: checksum(data), data };
    const r = decode(JSON.stringify(env));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.version).toBe(SAVE_VERSION);
    expect(r.state.cat.nextFindAt).toBe(10_000 + BALANCE.catFindIntervalMs[0]);
    expect(r.tab).toBeNull();
  });
});
