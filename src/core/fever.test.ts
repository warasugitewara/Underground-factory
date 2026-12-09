import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { collectEffects, globalMultiplier } from "./effects";
import { claimFever, FEVER_FALLBACK_U, updateFever } from "./fever";
import { seededRng } from "./game";
import type { FeverViewHint } from "./types";
import { newGame } from "./state";

const rngOf = (v: number) => () => v;

describe("fever", () => {
  it("spawns at nextSpawnAt, expires after 15s, next spawn within 180-480s", () => {
    const s = newGame(0);
    s.fever.nextSpawnAt = 1000;
    s.now = 999;
    expect(updateFever(s, CONTENT, rngOf(0.5))).toBeNull();
    s.now = 1000;
    expect(updateFever(s, CONTENT, rngOf(0.5))).toBe("spawned");
    expect(s.fever.spot!.expiresAt).toBe(16_000);
    expect(s.fever.nextSpawnAt).toBe(1000 + 180_000 + 0.5 * 300_000);
    s.now = 15_999;
    expect(updateFever(s, CONTENT, rngOf(0.5))).toBeNull();
    s.now = 16_000;
    expect(updateFever(s, CONTENT, rngOf(0.5))).toBe("expired");
    expect(s.fever.spot).toBeNull();
    const d = s.fever.nextSpawnAt - 1000;
    expect(d).toBeGreaterThanOrEqual(180_000);
    expect(d).toBeLessThanOrEqual(480_000);
  });
  it("claim without spot returns null", () => {
    expect(claimFever(newGame(0), CONTENT, rngOf(0))).toBeNull();
  });
  it("claiming frenzy multiplies money gain by 7 for 60s", () => {
    const s = newGame(0);
    const base = globalMultiplier(s, CONTENT);
    s.fever.spot = { layer: "topsoil", u: 0, v: 0, expiresAt: 15_000 };
    expect(claimFever(s, CONTENT, rngOf(0.1))).toBe("frenzy");
    expect(s.stats.feversClaimed).toBe(1);
    expect(s.fever.spot).toBeNull();
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base * 7);
    s.now = 59_999;
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base * 7);
    s.now = 60_000;
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base);
    updateFever(s, CONTENT, rngOf(0.5));
    expect(s.fever.active).toEqual([]);
    expect(collectEffects(s, CONTENT)).toBeTruthy();
  });
  it("drillRush lasts 15s; lucky gives money capped", () => {
    const s = newGame(0);
    s.fever.spot = { layer: "topsoil", u: 0, v: 0, expiresAt: 15_000 };
    expect(claimFever(s, CONTENT, rngOf(0.6))).toBe("drillRush");
    expect(s.fever.active[0]!.endsAt).toBe(15_000);
    s.money = 1000;
    s.fever.spot = { layer: "topsoil", u: 0, v: 0, expiresAt: 15_000 };
    expect(claimFever(s, CONTENT, rngOf(0.9))).toBe("lucky");
    expect(s.money).toBe(1000); // moneyPerSec 0 -> cap 0
  });
  it("spawns inside the visible, dug part of unlocked layers given a view hint", () => {
    const rng = seededRng(7);
    const hint: FeverViewHint = {
      u0: 0.2,
      u1: 0.4,
      layers: [
        { layer: "bedrock", v0: 0.3, v1: 0.6 },
        { layer: "magma", v0: 0, v1: 1 }, // まだ掘っていない層は使わない
        { layer: "topsoil", v0: 0.5, v1: 0.5 }, // 幅のない範囲も使わない
      ],
    };
    let calls = 0;
    for (let i = 0; i < 50; i++) {
      const s = newGame(0);
      s.depth = 200;
      s.fever.nextSpawnAt = 0;
      expect(
        updateFever(s, CONTENT, rng, () => {
          calls++;
          return hint;
        }),
      ).toBe("spawned");
      const sp = s.fever.spot!;
      expect(sp.layer).toBe("bedrock");
      expect(sp.u).toBeGreaterThanOrEqual(0.2);
      expect(sp.u).toBeLessThanOrEqual(0.4);
      expect(sp.v).toBeGreaterThanOrEqual(0.3);
      expect(sp.v).toBeLessThanOrEqual(0.6);
    }
    expect(calls).toBe(50);
  });
  it("asks for the view only when a vein spawns", () => {
    const s = newGame(0);
    s.fever.nextSpawnAt = 1000;
    let calls = 0;
    updateFever(s, CONTENT, rngOf(0.5), () => {
      calls++;
      return null;
    });
    expect(calls).toBe(0);
  });
  it("falls back to the frontier region of the current layer without a usable hint", () => {
    const rng = seededRng(3);
    for (const hint of [null, { u0: 0, u1: 1, layers: [] }, undefined]) {
      for (let i = 0; i < 20; i++) {
        const s = newGame(0);
        s.depth = 100; // 岩盤（50〜150m）のちょうど半分
        s.fever.nextSpawnAt = 0;
        updateFever(s, CONTENT, rng, hint === undefined ? undefined : () => hint);
        const sp = s.fever.spot!;
        expect(sp.layer).toBe("bedrock");
        expect(sp.v).toBeLessThanOrEqual(0.5);
        expect(sp.v).toBeGreaterThanOrEqual(0);
        expect(sp.u).toBeGreaterThanOrEqual(0);
        expect(sp.u).toBeLessThanOrEqual(1);
      }
    }
  });
  it("never places a spot inside the hint's avoid boxes (the dig face and its chamber)", () => {
    const rng = seededRng(11);
    const hint: FeverViewHint = {
      u0: 0,
      u1: 1,
      layers: [{ layer: "bedrock", v0: 0, v1: 1 }],
      avoid: [{ layer: "bedrock", u0: 0, u1: 0.5, v0: 0.4, v1: 1 }],
    };
    let below = 0;
    for (let i = 0; i < 300; i++) {
      const s = newGame(0);
      s.depth = 200;
      s.fever.nextSpawnAt = 0;
      updateFever(s, CONTENT, rng, () => hint);
      const sp = s.fever.spot!;
      expect(sp.layer).toBe("bedrock");
      const inside = sp.u >= 0 && sp.u <= 0.5 && sp.v >= 0.4 && sp.v <= 1;
      expect(inside).toBe(false);
      if (sp.v > 0.4) below++;
    }
    // 避ける箱の横（u > 0.5）には出る
    expect(below).toBeGreaterThan(50);
  });
  it("falls back to the frontier region when the avoid boxes cover the whole hint", () => {
    const rng = seededRng(5);
    const hint: FeverViewHint = {
      u0: 0.1,
      u1: 0.3,
      layers: [{ layer: "topsoil", v0: 0, v1: 1 }],
      avoid: [{ layer: "topsoil", u0: 0, u1: 0.4, v0: 0, v1: 1 }],
    };
    for (let i = 0; i < 20; i++) {
      const s = newGame(0);
      s.depth = 100;
      s.fever.nextSpawnAt = 0;
      updateFever(s, CONTENT, rng, () => hint);
      expect(s.fever.spot!.layer).toBe("bedrock");
    }
  });
  it("keeps the fallback spot right of the shaft and dig face at the left edge", () => {
    const rng = seededRng(9);
    for (let i = 0; i < 100; i++) {
      const s = newGame(0);
      s.depth = i % 2 === 0 ? 0 : 100;
      s.fever.nextSpawnAt = 0;
      updateFever(s, CONTENT, rng);
      const sp = s.fever.spot!;
      expect(sp.u).toBeGreaterThanOrEqual(FEVER_FALLBACK_U[0]);
      expect(sp.u).toBeLessThanOrEqual(FEVER_FALLBACK_U[1]);
    }
  });
});
