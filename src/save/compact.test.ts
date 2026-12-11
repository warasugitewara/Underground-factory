import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { buyMachine, buyMachines } from "../core/actions";
import { Game, seededRng } from "../core/game";
import { relocate } from "../core/prestige";
import { newGame } from "../core/state";
import type { GameState, MachineInstance } from "../core/types";
import { decode as decodeV1 } from "./__fixtures__/v1-decoder";
import { packMachines, unpackMachines } from "./compact";
import {
  COMPACT_VERSION,
  NEWEST_READABLE_VERSION,
  WRITE_COMPACT,
  checksum,
  decode,
  encode,
} from "./serialize";

/** 遊び込んだ工場：1台ずつ・まとめ買いを混ぜ、移転を1回はさむ。 */
function bigFactory(): GameState {
  const rng = seededRng(4);
  const s = newGame(10);
  s.depth = 1_300;
  s.money = 1e300;
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng() * xs.length)]!;
  const layers = CONTENT.layers.map((l) => l.id);
  const buyRandom = (k: number) => {
    for (let i = 0; i < k; i++) {
      const d = pick(CONTENT.machines);
      const place = d.placement === "layer" ? (d.homeLayer ?? pick(layers)) : d.placement;
      if (rng() < 0.1) buyMachines(s, CONTENT, d.id, place, 1 + Math.floor(rng() * 50));
      else buyMachine(s, CONTENT, d.id, place);
    }
  };
  buyRandom(300);
  s.earnedAllTime = 1e40;
  expect(relocate(s)).toBeGreaterThan(0);
  s.depth = 1_300;
  s.money = 1e300;
  buyRandom(600);
  expect(s.machines.length).toBeGreaterThan(500);
  return s;
}

describe("packMachines / unpackMachines", () => {
  it.each<[string, MachineInstance[]]>([
    ["no machines", []],
    ["one machine", [{ id: 1, type: "drill", layer: "topsoil", slot: 0 }]],
    [
      "ids from 0 and slots that go down",
      [
        { id: 0, type: "a", layer: "x", slot: 5 },
        { id: 3, type: "a", layer: "x", slot: 2 },
        { id: 4, type: "b", layer: "x", slot: 0 },
        { id: 9, type: "a", layer: "y", slot: 0 },
      ],
    ],
  ])("round-trips %s", (_, list) => {
    const packed = packMachines(list)!;
    expect(packed).not.toBeNull();
    expect(unpackMachines(JSON.parse(JSON.stringify(packed)))).toEqual(list);
  });

  it("round-trips a played factory exactly (relocation, single and bulk buys)", () => {
    const s = bigFactory();
    expect(unpackMachines(packMachines(s.machines))).toEqual(s.machines);
  });

  it("does not pack a list it could not give back in the same order", () => {
    const m = (id: number): MachineInstance => ({ id, type: "drill", layer: "topsoil", slot: 0 });
    expect(packMachines([m(2), m(1)])).toBeNull();
    expect(packMachines([m(1), m(1)])).toBeNull();
  });

  it.each<[string, unknown]>([
    ["not an array", { a: 1 }],
    ["a row that is not an array", [5]],
    ["a row without type", [[1, "x", 1, 0, 1]]],
    ["a run count of 0", [["drill", "x", 1, 0, 0]]],
    ["an id step of 0", [["drill", "x", 1, 0, 1, 0, 1, 1]]],
    ["a fractional slot step", [["drill", "x", 1, 0.5, 1]]],
    ["a run cut short", [["drill", "x", 1, 0]]],
    ["a negative slot", [["drill", "x", 1, -1, 1]]],
    [
      "the same id twice across rows",
      [
        ["a", "x", 2, 0, 1],
        ["b", "x", 2, 0, 1],
      ],
    ],
    ["far too many machines", [["drill", "x", 1, 0, 1e9]]],
  ])("rejects %s", (_, raw) => {
    expect(unpackMachines(raw)).toBeNull();
  });
});

describe("the compact save format (P6 step B)", () => {
  it("is switched off in this build: saves are written as plain version 1", () => {
    expect(WRITE_COMPACT).toBe(false);
    const text = encode(newGame(1), 1, "tab");
    expect(JSON.parse(text).v).toBe(1);
    expect(decodeV1(text).ok).toBe(true);
  });

  it("is told apart by its envelope version, which this build can read", () => {
    expect(COMPACT_VERSION).toBe(3);
    // 版4（短い形＋まとめた機械、Ruling AP）まで読める
    expect(NEWEST_READABLE_VERSION).toBe(4);
    const env = JSON.parse(encode(bigFactory(), 1, "tab", { compact: true }));
    expect(env.v).toBe(COMPACT_VERSION);
    const data = JSON.parse(env.data);
    expect(data.machines).toBeUndefined();
    expect(Array.isArray(data.machineGroups)).toBe(true);
  });

  it.each([false, true])("decode(encode(s)) deep-equals s (compact: %s)", (compact) => {
    for (const s of [newGame(5), bigFactory()]) {
      const r = decode(encode(s, 77, "t", { compact }));
      expect(r).toEqual({ ok: true, state: s, savedAt: 77, tab: "t" });
    }
  });

  it("a game played on after loading a compact save behaves the same as one never saved", () => {
    const s = bigFactory();
    const r = decode(encode(s, 1, undefined, { compact: true }));
    if (!r.ok) throw new Error("decode failed");
    const a = new Game({ content: CONTENT, state: structuredClone(s), rng: seededRng(1) });
    const b = new Game({ content: CONTENT, state: r.state, rng: seededRng(1) });
    for (const g of [a, b]) {
      g.advance(s.savedAt);
      g.advance(s.savedAt + 2_000);
      g.buyMachines("drill", "topsoil", 5);
      g.advance(s.savedAt + 4_000);
    }
    expect(b.state).toEqual(a.state);
  });

  it("falls back to the plain machine list inside a compact save when it cannot be packed", () => {
    const s = newGame(1);
    s.machines = [
      { id: 7, type: "drill", layer: "topsoil", slot: 1 },
      { id: 3, type: "drill", layer: "topsoil", slot: 0 },
    ];
    const text = encode(s, 1, undefined, { compact: true });
    expect(JSON.parse(text).v).toBe(COMPACT_VERSION);
    expect(decode(text)).toMatchObject({ ok: true, state: { machines: s.machines } });
  });

  it("rejects a compact save whose machine groups are broken", () => {
    const raw = { ...newGame(1), machines: undefined, machineGroups: [["drill", "x", 0, 0, 1]] };
    const data = JSON.stringify(raw);
    const text = JSON.stringify({
      app: "underground-factory",
      v: COMPACT_VERSION,
      savedAt: 1,
      sum: checksum(data),
      data,
    });
    expect(decode(text)).toEqual({ ok: false, reason: "shape" });
  });

  it("a plain machine list is still read from a version 1 or 2 envelope only as plain", () => {
    // 版1・2の封筒に machineGroups があっても、版1・2の形として読む（machines が無いので読めない）
    const raw = { ...newGame(1), machines: undefined, machineGroups: [] };
    const data = JSON.stringify(raw);
    for (const v of [1, 2]) {
      const text = JSON.stringify({
        app: "underground-factory",
        v,
        savedAt: 1,
        sum: checksum(data),
        data,
      });
      expect(decode(text)).toEqual({ ok: false, reason: "shape" });
    }
  });

  it("is much smaller for a big factory", () => {
    const s = bigFactory();
    const plain = encode(s, 1).length;
    const compact = encode(s, 1, undefined, { compact: true }).length;
    expect(compact).toBeLessThan(plain / 4);
  });
});
