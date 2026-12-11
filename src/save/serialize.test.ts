import { describe, it, expect, vi } from "vite-plus/test";
import { NEWEST_READABLE_VERSION, checksum, decode, encode, isNewerVersion } from "./serialize";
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
    env.v = NEWEST_READABLE_VERSION + 1;
    expect(decode(JSON.stringify(env))).toEqual({ ok: false, reason: "version" });
  });

  it("tells a save from a newer build (version too new) from other failures", () => {
    const env = JSON.parse(encode(newGame(1), 1));
    const as = (v: unknown, app = "underground-factory") => JSON.stringify({ ...env, v, app });
    expect(isNewerVersion(as(99))).toBe(true);
    expect(isNewerVersion(as(NEWEST_READABLE_VERSION + 1))).toBe(true);
    // 読める版・壊れた版・ほかのアプリ・読めない文字列は「新しい版」ではない
    for (const v of [1, NEWEST_READABLE_VERSION, 0, -1, 1.5, "99", null]) {
      expect(isNewerVersion(as(v)), String(v)).toBe(false);
    }
    expect(isNewerVersion(as(99, "other-app"))).toBe(false);
    expect(isNewerVersion("garbage{")).toBe(false);
    expect(isNewerVersion("[]")).toBe(false);
    expect(isNewerVersion(null)).toBe(false);
  });

  it("reads the version of a big save without parsing all of it", () => {
    const s = newGame(1);
    for (let i = 1; i <= 2_000; i++)
      s.machines.push({ id: i, type: "drill", layer: "topsoil", slot: i });
    const text = JSON.stringify({ ...JSON.parse(encode(s, 1)), v: 99 });
    const parse = vi.spyOn(JSON, "parse");
    try {
      expect(isNewerVersion(text)).toBe(true);
      expect(isNewerVersion(encode(s, 1))).toBe(false);
      expect(parse).not.toHaveBeenCalled();
    } finally {
      parse.mockRestore();
    }
    // 封筒の欄の順が違うもの（手で直したファイルなど）も、同じ決まりで読む
    const env = JSON.parse(encode(newGame(1), 1));
    const reordered = (v: unknown) =>
      JSON.stringify({ v, savedAt: 1, sum: env.sum, data: env.data, app: env.app });
    expect(isNewerVersion(reordered(99))).toBe(true);
    expect(isNewerVersion(reordered(1))).toBe(false);
    expect(isNewerVersion(reordered(99.5))).toBe(false);
    expect(isNewerVersion('{"app":"underground-factory","v":99.5,"data":""}')).toBe(false);
    expect(isNewerVersion('{"app":"underground-factory","v":1e2,"data":""}')).toBe(true);
    expect(isNewerVersion('{"app":"other","v":99}')).toBe(false);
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
