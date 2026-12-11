import { describe, it, expect, vi } from "vite-plus/test";
import { startLoop } from "./loop";

/** requestAnimationFrame の代わり：次のフレームを手で回す。 */
function fakeRaf() {
  let next: ((t: number) => void) | null = null;
  return {
    raf: (cb: (t: number) => void) => {
      next = cb;
    },
    frame(t: number) {
      const cb = next;
      next = null;
      cb?.(t);
    },
    armed: () => next !== null,
  };
}

describe("startLoop (one loop for the game, the autosave and the map)", () => {
  it("runs every stage once per frame, in order", () => {
    const r = fakeRaf();
    const log: string[] = [];
    startLoop(
      [
        ["advance", (t) => log.push(`advance ${t}`)],
        ["autosave", () => log.push("autosave")],
        ["render", (t) => log.push(`render ${t}`)],
      ],
      { raf: r.raf, onError: () => {}, now: () => 1 },
    );
    expect(log).toEqual(["advance 1", "autosave", "render 1"]);
    r.frame(17);
    expect(log.slice(3)).toEqual(["advance 17", "autosave", "render 17"]);
  });

  it.each(["advance", "autosave", "render"])(
    "keeps running the other stages and the next frames when %s throws",
    (bad) => {
      const r = fakeRaf();
      const ran = { advance: 0, autosave: 0, render: 0 };
      const onError = vi.fn();
      const stage = (name: keyof typeof ran) => () => {
        ran[name]++;
        if (name === bad) throw new Error(`${name} broke`);
      };
      startLoop(
        [
          ["advance", stage("advance")],
          ["autosave", stage("autosave")],
          ["render", stage("render")],
        ],
        { raf: r.raf, onError, now: () => 0 },
      );
      for (let i = 1; i <= 5; i++) r.frame(i * 16);
      expect(ran).toEqual({ advance: 6, autosave: 6, render: 6 });
      expect(r.armed()).toBe(true);
      expect(onError).toHaveBeenCalledTimes(6);
      expect(onError.mock.calls[0]![0]).toBe(bad);
    },
  );

  it("stop() ends the loop", () => {
    const r = fakeRaf();
    let n = 0;
    const stop = startLoop([["advance", () => n++]], {
      raf: r.raf,
      onError: () => {},
      now: () => 0,
    });
    r.frame(16);
    stop();
    r.frame(32);
    expect(n).toBe(2);
  });
});
