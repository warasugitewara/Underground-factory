import { describe, expect, it } from "vite-plus/test";
import { CONTENT } from "../content";
import { Game, seededRng } from "./game";
import {
  GUIDE_CLOSING_MS,
  GUIDE_END,
  GUIDE_FINISHED,
  GUIDE_STEPS,
  guideFromSave,
  guideLine,
  guideReview,
  guideTarget,
  hideGuide,
  settleGuide,
  showGuide,
  updateGuide,
} from "./guide";
import { relocate } from "./prestige";
import { newGame } from "./state";
import type { GameState } from "./types";

const buy = (s: GameState, type: string, layer = "topsoil") => {
  s.machines.push({ id: s.nextMachineId++, type, layer, slot: 0 });
};
const ids = () => GUIDE_STEPS.map((x) => x.id);

describe("first-play guide", () => {
  it("has the steps in an order the starting state allows", () => {
    // 新しいゲームには機械も出荷所もない。精錬炉は岩盤（50 m）で解放なので、岩盤のあと
    expect(ids()).toEqual([
      "dig",
      "drill",
      "belt",
      "depot",
      "feed",
      "digger",
      "bedrock",
      "smelter",
    ]);
    // 進み具合は段の id で持つ（段を足したり並べ替えたりしても、セーブの意味が変わらない）
    expect(GUIDE_END).toBe("closing");
    expect(GUIDE_FINISHED).toBe("done");
  });

  it("a new game starts at step 1, shown", () => {
    const s = newGame(1_000);
    expect(s.guide).toEqual({ step: "dig", hidden: false, closeAt: 0 });
    expect(guideLine(s)).toEqual({ kind: "step", index: 0, total: GUIDE_STEPS.length, id: "dig" });
  });

  it("advances when the state meets the step, one step at a time in order", () => {
    const s = newGame(1_000);
    expect(updateGuide(s, CONTENT)).toBe(false);
    s.stats.clicks = 1;
    expect(updateGuide(s, CONTENT)).toBe(true);
    expect(guideLine(s)).toMatchObject({ index: 1, id: "drill" });
    buy(s, "drill");
    updateGuide(s, CONTENT);
    expect(guideLine(s)).toMatchObject({ id: "belt" });
  });

  it("names what to point at for each step", () => {
    const s = newGame(1_000);
    expect(guideTarget(s)).toEqual({ kind: "dig" });
    s.guide.step = "drill";
    expect(guideTarget(s)).toEqual({ kind: "machine", id: "drill" });
    s.guide.step = "feed";
    expect(guideTarget(s)).toEqual({ kind: "feed" });
    s.guide.hidden = true;
    expect(guideTarget(s)).toEqual({ kind: "none" });
  });

  it("skips steps the player already did", () => {
    const s = newGame(1_000);
    s.stats.clicks = 3;
    buy(s, "drill");
    s.cat.lastFedAt = 900; // 先に猫に餌をあげた
    updateGuide(s, CONTENT);
    expect(guideLine(s)).toMatchObject({ id: "belt" });
    buy(s, "belt");
    buy(s, "ship-depot", "surface");
    updateGuide(s, CONTENT);
    // 餌はもうあげているので、掘削機へ
    expect(guideLine(s)).toMatchObject({ id: "digger" });
  });

  it("never goes back when a condition stops holding", () => {
    const s = newGame(1_000);
    s.stats.clicks = 1;
    buy(s, "drill");
    updateGuide(s, CONTENT);
    s.machines = [];
    updateGuide(s, CONTENT);
    expect(guideLine(s)).toMatchObject({ id: "belt" });
  });

  it("shows a closing line after the last step, then finishes after a while", () => {
    const s = newGame(1_000);
    s.stats.clicks = 1;
    s.cat.lastFedAt = 1_000;
    s.depth = 50;
    for (const m of ["drill", "belt", "digger", "smelter"]) buy(s, m);
    buy(s, "ship-depot", "surface");
    s.now = 5_000;
    updateGuide(s, CONTENT);
    expect(s.guide.step).toBe(GUIDE_END);
    expect(guideLine(s)).toEqual({ kind: "closing" });
    s.now = 5_000 + GUIDE_CLOSING_MS - 1;
    expect(updateGuide(s, CONTENT)).toBe(false);
    expect(guideLine(s)).toEqual({ kind: "closing" });
    s.now = 5_000 + GUIDE_CLOSING_MS;
    expect(updateGuide(s, CONTENT)).toBe(true);
    expect(s.guide.step).toBe(GUIDE_FINISHED);
    expect(guideLine(s)).toBeNull();
  });

  it("on load, completes done steps silently: a save past every step shows nothing", () => {
    const s = newGame(1_000);
    s.stats.clicks = 40;
    s.cat.lastFedAt = 500;
    s.depth = 120;
    for (const m of ["drill", "belt", "digger", "smelter"]) buy(s, m);
    buy(s, "ship-depot", "surface");
    settleGuide(s, CONTENT);
    expect(s.guide.step).toBe(GUIDE_FINISHED);
    expect(guideLine(s)).toBeNull();
  });

  it("on load, a save part-way through resumes at its first unmet step", () => {
    const s = newGame(1_000);
    s.stats.clicks = 4;
    buy(s, "drill");
    settleGuide(s, CONTENT);
    expect(guideLine(s)).toMatchObject({ id: "belt" });
  });

  it("on load, a closing line that was still showing is finished", () => {
    const s = newGame(1_000);
    s.guide = { step: GUIDE_END, hidden: false, closeAt: 9e15 };
    settleGuide(s, CONTENT);
    expect(s.guide.step).toBe(GUIDE_FINISHED);
  });

  it("an old save from a player who already relocated shows nothing (relocate keeps stats and cat)", () => {
    const s = newGame(1_000);
    s.stats.clicks = 500;
    s.cat.lastFedAt = 900;
    s.stats.relocations = 1;
    s.blueprints.total = 3;
    // 移転した直後で、機械はまだ無い
    settleGuide(s, CONTENT);
    expect(s.guide.step).toBe(GUIDE_FINISHED);
    expect(guideLine(s)).toBeNull();
  });

  it("an unknown step id (from a later version) restarts and catches up", () => {
    const s = newGame(1_000);
    s.stats.clicks = 2;
    s.guide.step = "teleporter";
    settleGuide(s, CONTENT);
    expect(guideLine(s)).toMatchObject({ id: "drill", index: 1 });
  });

  it("reads a stored guide: ids kept, the earlier numeric index converted, junk defaulted", () => {
    expect(guideFromSave({ step: "belt", hidden: true, closeAt: 5 })).toEqual({
      step: "belt",
      hidden: true,
      closeAt: 5,
    });
    // 公開前の版は段を添字で書いていた
    expect(guideFromSave({ step: 2, hidden: false, closeAt: 0 })).toMatchObject({ step: "belt" });
    expect(guideFromSave({ step: GUIDE_STEPS.length, hidden: false, closeAt: 7 })).toMatchObject({
      step: GUIDE_END,
    });
    expect(guideFromSave({ step: GUIDE_STEPS.length + 1, hidden: true, closeAt: 0 })).toEqual({
      step: GUIDE_FINISHED,
      hidden: true,
      closeAt: 0,
    });
    for (const junk of [undefined, null, "x", { step: -1, hidden: false }, { step: "dig" }, []])
      expect(guideFromSave(junk)).toEqual({ step: "dig", hidden: false, closeAt: 0 });
  });

  it("can be hidden and shown again; hiding the closing line finishes it", () => {
    const s = newGame(1_000);
    hideGuide(s);
    expect(s.guide.hidden).toBe(true);
    expect(guideLine(s)).toBeNull();
    // 隠していても進み具合は数える
    s.stats.clicks = 1;
    updateGuide(s, CONTENT);
    showGuide(s);
    expect(guideLine(s)).toMatchObject({ id: "drill" });

    s.guide = { step: GUIDE_END, hidden: false, closeAt: 9e15 };
    hideGuide(s);
    expect(s.guide.step).toBe(GUIDE_FINISHED);
  });

  it("relocation does not bring the guide back", () => {
    const s = newGame(1_000);
    s.stats.clicks = 1;
    updateGuide(s, CONTENT);
    s.earnedAllTime = 1e15;
    expect(relocate(s)).toBeGreaterThan(0);
    expect(s.guide.step).toBe(GUIDE_FINISHED);
    expect(guideLine(s)).toBeNull();
  });

  it("the game advances the guide on clicks, purchases and ticks, and settles on load", () => {
    const g = new Game({ content: CONTENT, state: newGame(1_000), rng: seededRng(1) });
    g.click();
    expect(guideLine(g.state)).toMatchObject({ id: "drill" });
    g.state.money = 1e6;
    g.buyMachine("drill", "topsoil");
    expect(guideLine(g.state)).toMatchObject({ id: "belt" });
    // 状態を直接書き換えても、次のティックで追いつく
    g.state.machines.push({ id: 99, type: "belt", layer: "topsoil", slot: 1 });
    g.advance(1_000 + 200);
    expect(guideLine(g.state)).toMatchObject({ id: "depot" });

    const done = newGame(5_000);
    done.stats.clicks = 1;
    done.cat.lastFedAt = 1;
    done.depth = 60;
    for (const m of ["drill", "belt", "digger", "smelter"]) buy(done, m);
    buy(done, "ship-depot", "surface");
    const loaded = new Game({ content: CONTENT, state: done, rng: seededRng(1) });
    expect(guideLine(loaded.state)).toBeNull();
    // 差し替え（はじめから）も同じ
    g.replaceState(newGame(2_000));
    expect(guideLine(g.state)).toMatchObject({ index: 0, id: "dig" });
  });
});

describe("reviewing the guide (play-test: it vanished early, and could not be read again)", () => {
  it("lists every step with what is done, even when hidden or finished", () => {
    const s = newGame(0);
    s.stats.clicks = 1;
    buy(s, "drill");
    updateGuide(s, CONTENT);
    const states = () => guideReview(s, CONTENT).map((r) => r.state);
    expect(guideReview(s, CONTENT).map((r) => r.id)).toEqual(ids());
    expect(states().slice(0, 4)).toEqual(["done", "done", "current", "todo"]);
    hideGuide(s);
    expect(states().slice(0, 3)).toEqual(["done", "done", "current"]);
    // 先に済ませた段（餌）は、いまの段より後ろでも済み
    s.cat.lastFedAt = 1;
    expect(states()[4]).toBe("done");
    s.guide.step = GUIDE_FINISHED;
    expect(states().every((x) => x === "done")).toBe(true);
  });
});
