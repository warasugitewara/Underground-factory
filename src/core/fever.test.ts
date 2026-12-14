import { describe, it, expect } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { buyMachine } from "./actions";
import { comboCount } from "./combo";
import { collectEffects, globalMultiplier } from "./effects";
import {
  catPetFever,
  claimFever,
  FEVER_FALLBACK_U,
  newCatPetMemo,
  specialCandidates,
  specialMul,
  updateFever,
} from "./fever";
import { seededRng } from "./game";
import { computeRates } from "./rates";
import type { FeverViewHint, GameState } from "./types";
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
    expect(claimFever(s, CONTENT, rngOf(0.1))?.kind).toBe("frenzy");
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
    expect(claimFever(s, CONTENT, rngOf(0.6))?.kind).toBe("drillRush");
    expect(s.fever.active[0]!.endsAt).toBe(15_000);
    s.money = 1000;
    s.fever.spot = { layer: "topsoil", u: 0, v: 0, expiresAt: 15_000 };
    expect(claimFever(s, CONTENT, rngOf(0.9))?.kind).toBe("lucky");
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

/** 決まった順に値を返す乱数（尽きたら最後の値を返し続ける）。 */
const seq = (...vs: number[]) => {
  let i = 0;
  return () => vs[Math.min(i++, vs.length - 1)]!;
};
/** 種類 type の機械を n 台、置き場 layer に置く（台数の索引だけを見る処理のためのもの）。 */
const put = (s: GameState, type: string, layer: string, n: number) => {
  for (let i = 0; i < n; i++) s.machines.push({ id: s.nextMachineId++, type, layer, slot: i });
};
const withSpot = (s: GameState) => {
  s.fever.spot = { layer: "topsoil", u: 0, v: 0, expiresAt: s.now + 15_000 };
  return s;
};
/** コンボで早まらないように、次の鉱脈を十分あとに。 */
const FAR = 1e12;

describe("stage specials (C1)", () => {
  it("with an eligible stage: 40% frenzy, 20% drill rush, 20% lucky, 20% special", () => {
    const at = (r: number) => {
      const s = newGame(0);
      put(s, "belt", "topsoil", 10);
      return claimFever(withSpot(s), CONTENT, seq(r, 0, 0.99))!.kind;
    };
    expect([0, 0.399].map(at)).toEqual(["frenzy", "frenzy"]);
    expect([0.4, 0.599].map(at)).toEqual(["drillRush", "drillRush"]);
    expect([0.6, 0.799].map(at)).toEqual(["lucky", "lucky"]);
    expect([0.8, 0.999].map(at)).toEqual(["special", "special"]);
  });
  it("without one (under 10 machines of every stage): the old 50% / 25% / 25%", () => {
    const at = (r: number) => {
      const s = newGame(0);
      put(s, "belt", "topsoil", 9);
      put(s, "drill", "topsoil", 9);
      return claimFever(withSpot(s), CONTENT, seq(r, 0.99))!.kind;
    };
    expect([0, 0.499].map(at)).toEqual(["frenzy", "frenzy"]);
    expect([0.5, 0.749].map(at)).toEqual(["drillRush", "drillRush"]);
    expect([0.75, 0.999].map(at)).toEqual(["lucky", "lucky"]);
  });
  it("counts a stage over every layer and the surface, and never the cat's feeder", () => {
    const s = newGame(0);
    put(s, "drill", "topsoil", 4);
    put(s, "drill", "bedrock", 3);
    put(s, "drill-fast", "lake", 3);
    put(s, "ship-depot", "surface", 9);
    put(s, "auto-feeder", "surface", 12);
    expect(specialCandidates(s, CONTENT)).toEqual([{ stage: "mine", count: 10 }]);
  });
  it("picks one eligible stage uniformly", () => {
    const pick = (r: number) => {
      const s = newGame(0);
      put(s, "drill", "topsoil", 10);
      put(s, "belt", "topsoil", 20);
      const c = claimFever(withSpot(s), CONTENT, seq(0.9, r, 0.99))!;
      return c.kind === "special" ? c.stage : null;
    };
    expect([0, 0.49, 0.5, 0.99].map(pick)).toEqual(["mine", "mine", "transport", "transport"]);
  });
  it("10 belts → ×2 for 30s, 250 → ×20 (the cap); the mul is frozen when it is claimed", () => {
    const s = newGame(0);
    s.fever.nextSpawnAt = FAR;
    const base = globalMultiplier(s, CONTENT);
    put(s, "belt", "topsoil", 10);
    const c = claimFever(withSpot(s), CONTENT, seq(0.9, 0, 0.99))!;
    expect(c).toEqual({
      kind: "special",
      stage: "transport",
      count: 10,
      mul: 2,
      combo: 1,
      comboUp: false,
    });
    expect(s.fever.specials).toEqual([{ stage: "transport", mul: 2, endsAt: 30_000 }]);
    expect(s.fever.active).toEqual([]); // 古いページが読めるように、active には入れない
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base * 2);
    put(s, "belt", "topsoil", 50); // 買い足しても倍率は変わらない
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base * 2);
    s.now = 30_000;
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base);
    updateFever(s, CONTENT, rngOf(0.5));
    expect(s.fever.specials).toEqual([]);

    const big = newGame(0);
    put(big, "belt", "topsoil", 250);
    const b = claimFever(withSpot(big), CONTENT, seq(0.9, 0, 0.99))!;
    expect(b.kind === "special" && b.mul).toBe(20);
    expect(specialMul(10)).toBe(2);
    expect(specialMul(190)).toBe(20);
    expect(specialMul(1000)).toBe(20);
  });
  it("lasts longer with feverDuration (the fever-long upgrade doubles it)", () => {
    const s = newGame(0);
    s.upgrades.push("fever-long");
    put(s, "belt", "topsoil", 10);
    claimFever(withSpot(s), CONTENT, seq(0.9, 0, 0.99));
    expect(s.fever.specials[0]!.endsAt).toBe(60_000);
    claimFever(withSpot(s), CONTENT, seq(0.1, 0.99));
    expect(s.fever.active).toEqual([{ kind: "frenzy", endsAt: 120_000 }]);
  });
});

describe("stacking fevers (C2)", () => {
  it("the same kind extends the one entry instead of adding a second", () => {
    const s = newGame(0);
    s.fever.nextSpawnAt = FAR;
    const base = globalMultiplier(s, CONTENT);
    claimFever(withSpot(s), CONTENT, seq(0.1, 0.99));
    s.now = 20_000;
    const c = claimFever(withSpot(s), CONTENT, seq(0.1, 0.99))!;
    expect(c).toEqual({ kind: "frenzy", combo: 1, comboUp: false });
    expect(s.fever.active).toEqual([{ kind: "frenzy", endsAt: 120_000 }]);
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base * 7); // 掛け合わせない
    claimFever(withSpot(s), CONTENT, seq(0.6, 0.99));
    claimFever(withSpot(s), CONTENT, seq(0.6, 0.99));
    expect(s.fever.active).toEqual([
      { kind: "frenzy", endsAt: 120_000 },
      { kind: "drillRush", endsAt: 50_000 },
    ]);
  });
  it("a special of the same stage extends and keeps the larger mul; another stage coexists", () => {
    const s = newGame(0);
    s.fever.nextSpawnAt = FAR;
    put(s, "belt", "topsoil", 20);
    claimFever(withSpot(s), CONTENT, seq(0.9, 0, 0.99)); // 運搬 ×3
    s.now = 10_000;
    s.machines = s.machines.slice(0, 10); // 台数が減っても、大きいほうの倍率のまま
    const c = claimFever(withSpot(s), CONTENT, seq(0.9, 0, 0.99))!;
    expect(c.kind === "special" && c.mul).toBe(2);
    expect(s.fever.specials).toEqual([{ stage: "transport", mul: 3, endsAt: 60_000 }]);
    put(s, "drill", "topsoil", 15);
    const d = claimFever(withSpot(s), CONTENT, seq(0.9, 0, 0.99))!;
    expect(d).toMatchObject({ kind: "special", stage: "mine", mul: 2.5, combo: 2, comboUp: true });
    expect(s.fever.specials).toHaveLength(2);
  });
  it("different kinds multiply in the rates", () => {
    const s = newGame(0);
    s.money = 1e9;
    s.fever.nextSpawnAt = FAR;
    for (const [t, l] of [
      ["drill", "topsoil"],
      ["belt", "topsoil"],
      ["ship-depot", "surface"],
    ] as const)
      for (let i = 0; i < 10; i++) buyMachine(s, CONTENT, t, l);
    const base = computeRates(s, CONTENT).moneyPerSec;
    expect(base).toBeGreaterThan(0);
    const one = claimFever(withSpot(s), CONTENT, seq(0.1, 0.99))!; // 鉱脈フィーバー ×7
    expect(one.comboUp).toBe(false);
    const two = claimFever(withSpot(s), CONTENT, seq(0.9, 0, 0.99))!; // 採掘スペシャル ×2
    expect(two).toMatchObject({ kind: "special", stage: "mine", mul: 2, combo: 2, comboUp: true });
    expect(computeRates(s, CONTENT).moneyPerSec).toBeCloseTo(base * 7 * 2, 6);
    const three = claimFever(withSpot(s), CONTENT, seq(0.9, 0.5, 0.99))!; // 運搬スペシャル ×2
    expect(three).toMatchObject({ stage: "transport", combo: 3, comboUp: true });
    expect(computeRates(s, CONTENT).moneyPerSec).toBeCloseTo(base * 7 * 2 * 2, 6);
    expect(comboCount(s)).toBe(3);
    // 同じものを延ばしてもコンボは増えない
    expect(claimFever(withSpot(s), CONTENT, seq(0.1, 0.99))).toMatchObject({
      combo: 3,
      comboUp: false,
    });
    s.now = 30_000; // スペシャル2つが切れる
    expect(comboCount(s)).toBe(1);
  });
  it("a combo chance moves the next vein earlier, never later", () => {
    const claimAt = (next: number, ...rs: number[]) => {
      const s = newGame(0);
      s.fever.nextSpawnAt = next;
      claimFever(withSpot(s), CONTENT, seq(...rs));
      return s.fever.nextSpawnAt;
    };
    // 鉱脈フィーバー（60秒）：25% で 60秒 × U(0.2, 0.6) 後へ
    expect(claimAt(FAR, 0.1, 0.24, 0)).toBe(12_000);
    expect(claimAt(FAR, 0.1, 0.24, 0.5)).toBe(24_000);
    expect(claimAt(FAR, 0.1, 0.24, 0.999_999)).toBeCloseTo(36_000, 0);
    expect(claimAt(FAR, 0.1, 0.25, 0)).toBe(FAR); // 外れ
    expect(claimAt(10_000, 0.1, 0, 0)).toBe(10_000); // もっと早い予定は遅らせない
    expect(claimAt(FAR, 0.9, 0, 0)).toBe(FAR); // ラッキーは時間つきでない
    // ドリルラッシュは 15秒が元
    expect(claimAt(FAR, 0.6, 0, 0)).toBe(3_000);
  });
  it("feverInterval ×0.5 halves both bounds of the spawn interval", () => {
    const next = (rng: number, upgrades: string[]) => {
      const s = newGame(0);
      s.upgrades.push(...upgrades);
      s.fever.nextSpawnAt = 0;
      updateFever(s, CONTENT, rngOf(rng));
      return s.fever.nextSpawnAt;
    };
    const [lo, hi] = BALANCE.feverIntervalMs;
    expect(next(0, [])).toBe(lo);
    expect(next(1, [])).toBe(hi);
    expect(next(0, ["fever-often"])).toBe(lo / 2);
    expect(next(1, ["fever-often"])).toBe(hi / 2);
  });
});

describe("petting the cat (play-test)", () => {
  const cfg = BALANCE.catPetFever;
  it("is a very rare, short frenzy that never stacks its mul", () => {
    expect(cfg.chance).toBeLessThanOrEqual(1 / 200);
    expect(cfg.durationMs).toBeLessThan(60_000);
    const s = newGame(0);
    const base = globalMultiplier(s, CONTENT);
    const memo = newCatPetMemo();
    s.now = 10_000;
    expect(catPetFever(s, rngOf(0.5), memo)).toBe(false);
    expect(s.fever.active).toEqual([]);
    s.now = 20_000;
    expect(catPetFever(s, rngOf(0), memo)).toBe(true);
    expect(s.fever.active).toEqual([{ kind: "frenzy", endsAt: 20_000 + cfg.durationMs }]);
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base * 7);
    s.now = 20_000 + cfg.durationMs;
    expect(globalMultiplier(s, CONTENT)).toBeCloseTo(base);
  });
  it("rolls at most once per rollGapMs, so mashing the cat gains nothing", () => {
    const s = newGame(0);
    const memo = newCatPetMemo();
    let rolls = 0;
    const rng = () => {
      rolls++;
      return 0.9;
    };
    // 10 秒のあいだ 0.1 秒ごとになでても、くじは 5 回だけ
    for (let t = 0; t < 10_000; t += 100) {
      s.now = 50_000 + t;
      catPetFever(s, rng, memo);
    }
    expect(rolls).toBe(10_000 / cfg.rollGapMs);
  });
  it("after a hit, it does not roll again until the cooldown ends", () => {
    const s = newGame(0);
    const memo = newCatPetMemo();
    s.now = 1_000;
    expect(catPetFever(s, rngOf(0), memo)).toBe(true);
    s.now = 1_000 + cfg.cooldownMs - 1;
    expect(catPetFever(s, rngOf(0), memo)).toBe(false);
    s.now = 1_000 + cfg.cooldownMs;
    expect(catPetFever(s, rngOf(0), memo)).toBe(true);
  });
  it("extends a frenzy that is already on instead of adding a second", () => {
    const s = newGame(0);
    s.now = 5_000;
    s.fever.active = [{ kind: "frenzy", endsAt: 30_000 }];
    expect(catPetFever(s, rngOf(0), newCatPetMemo())).toBe(true);
    expect(s.fever.active).toEqual([{ kind: "frenzy", endsAt: 30_000 + cfg.durationMs }]);
  });
});
