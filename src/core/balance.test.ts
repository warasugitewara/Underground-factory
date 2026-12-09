import { describe, it, expect } from "vite-plus/test";
import { CONTENT } from "../content";
import { buyMachine, click, machineCost, ownedCount } from "./actions";
import { isUnlocked, unlockedLayers } from "./dig";
import { newGame } from "./state";
import { tick } from "./tick";
import type { GameState } from "./types";

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 5クリック/秒 + 「買える中で一番安い解放済みの機械」を買う貪欲ボット。 */
function runBot(stop: (s: GameState) => boolean, maxMs: number) {
  const s = newGame(0);
  const rng = seeded(1);
  const STEP = 100;
  let firstMachineAt = -1;
  let clickAcc = 0;
  for (let t = 0; t < maxMs; t += STEP) {
    clickAcc += 0.5; // 5/sec * 0.1s
    while (clickAcc >= 1) {
      click(s, CONTENT);
      clickAcc -= 1;
    }
    let best: { id: string; layer: string; cost: number } | null = null;
    const deepest = unlockedLayers(s, CONTENT).at(-1)!.id;
    for (const def of CONTENT.machines) {
      if (def.stage === "cat" || !isUnlocked(def.unlock, s)) continue;
      const owned = ownedCount(s, def.id);
      if (owned >= 50) continue;
      const cost = machineCost(def, owned);
      if (cost > s.money) continue;
      if (!best || cost < best.cost) {
        best = { id: def.id, layer: def.placement === "layer" ? deepest : def.placement, cost };
      }
    }
    if (best && buyMachine(s, CONTENT, best.id, best.layer) && firstMachineAt < 0) {
      firstMachineAt = s.now;
    }
    tick(s, CONTENT, STEP, rng);
    if (stop(s)) break;
  }
  return { s, firstMachineAt };
}

describe("balance (greedy bot)", () => {
  it("first machine is affordable within 60s", () => {
    const { firstMachineAt } = runBot((st) => st.machines.length > 0, 60_000);
    expect(firstMachineAt).toBeGreaterThan(0);
    expect(firstMachineAt).toBeLessThanOrEqual(60_000);
  });
  it("reaches bedrock (50m) between 5 and 15 minutes", () => {
    const { s } = runBot((st) => st.depth >= 50, 20 * 60_000);
    expect(s.depth).toBeGreaterThanOrEqual(50);
    expect(s.now).toBeGreaterThanOrEqual(5 * 60_000);
    expect(s.now).toBeLessThanOrEqual(15 * 60_000);
  });
});
