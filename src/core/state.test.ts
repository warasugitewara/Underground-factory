import { describe, expect, it } from "vite-plus/test";
import { newGame, shiftClock } from "./state";

const T0 = 1_000_000;

describe("shiftClock", () => {
  it("moves every time in the state by the same amount, and nothing else", () => {
    const s = newGame(T0);
    s.cat.lastFedAt = T0 - 60_000;
    s.fever.spot = { layer: "topsoil", u: 0.5, v: 0.5, expiresAt: T0 + 5_000 };
    s.fever.active = [{ kind: "frenzy", endsAt: T0 + 30_000 }];
    s.fever.specials = [{ stage: "mine", mul: 2, endsAt: T0 + 20_000 }];
    s.worms.list = [
      { id: 1, layer: "magma", u: 0.5, v: 0.5, eaten: 10, since: T0 - 7_200_000, golden: false },
    ];
    const want = structuredClone(s);
    want.now += 500;
    want.cat.lastFedAt += 500;
    want.cat.nextFindAt += 500;
    want.fever.nextSpawnAt += 500;
    want.fever.spot!.expiresAt += 500;
    want.fever.active[0]!.endsAt += 500;
    want.fever.specials[0]!.endsAt += 500;
    want.worms.nextSpawnAt += 500;
    want.worms.list[0]!.since += 500;
    shiftClock(s, 500);
    expect(s).toEqual(want);
  });

  it("keeps a cat that was never fed as never fed", () => {
    const s = newGame(T0);
    shiftClock(s, 500);
    expect(s.cat.lastFedAt).toBe(0);
    expect(s.fever.spot).toBeNull();
  });
});
