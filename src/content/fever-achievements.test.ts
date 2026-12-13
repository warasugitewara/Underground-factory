import { describe, expect, it } from "vite-plus/test";
import { newGame } from "../core/state";
import type { GameState } from "../core/types";
import { CONTENT } from "./index";

const check = (id: string) => (s: GameState) =>
  CONTENT.achievements.find((a) => a.id === id)!.check(s, CONTENT);

describe("fever achievements", () => {
  it("come right after fever-10", () => {
    const ids = CONTENT.achievements.map((a) => a.id);
    const i = ids.indexOf("fever-10");
    expect(ids.slice(i + 1, i + 4)).toEqual(["special-1", "combo-2", "combo-3"]);
  });
  it("special-1 while a special is active; combo-2 / combo-3 with 2 / 3 distinct fevers", () => {
    const s = newGame(1_000);
    expect(check("special-1")(s)).toBe(false);
    s.fever.active = [
      { kind: "frenzy", endsAt: 5_000 },
      { kind: "lucky", endsAt: 5_000 }, // 時間つきでないものは数えない
    ];
    expect(check("combo-2")(s)).toBe(false);
    s.fever.specials = [{ stage: "mine", mul: 2, endsAt: 5_000 }];
    expect(check("special-1")(s)).toBe(true);
    expect(check("combo-2")(s)).toBe(true);
    expect(check("combo-3")(s)).toBe(false);
    s.fever.specials.push({ stage: "ship", mul: 2, endsAt: 5_000 });
    expect(check("combo-3")(s)).toBe(true);
    s.now = 5_000; // 全部切れた
    expect(check("special-1")(s)).toBe(false);
    expect(check("combo-2")(s)).toBe(false);
  });
});
