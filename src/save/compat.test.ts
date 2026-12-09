import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { Game, seededRng } from "../core/game";
import { GUIDE_FINISHED, guideLine } from "../core/guide";
import { newGame } from "../core/state";
import { BALANCE_REV, SAVE_VERSION } from "../core/types";
import { decode as decodeV1 } from "./__fixtures__/v1-decoder";
import v1Save from "./__fixtures__/v1-save.json";
import { checksum, decode, encode } from "./serialize";

/** 遊んだあとの、いまの版の状態（新しい欄も埋まっている）。 */
function played() {
  const g = new Game({ content: CONTENT, state: newGame(1_000), rng: seededRng(2) });
  g.state.money = 1e6;
  for (const [t, l] of [
    ["digger", "frontier"],
    ["drill", "topsoil"],
    ["belt", "topsoil"],
    ["smelter", "topsoil"],
    ["ship-depot", "surface"],
  ] as const)
    g.buyMachine(t, l);
  g.feedCat();
  g.advance(60_000);
  g.state.fever.spot = { layer: "topsoil", u: 0.5, v: 0.5, expiresAt: 70_000 };
  return g.state;
}

describe("save compatibility with the first published version (r3)", () => {
  it("writes save version 1", () => {
    expect(SAVE_VERSION).toBe(1);
    expect(JSON.parse(encode(newGame(1), 1, "tab")).v).toBe(1);
  });

  it("the OLD v1 decoder (7559537) accepts a save written by the new code", () => {
    const s = played();
    const text = encode(s, 5_000, "some-tab");
    const old = decodeV1(text);
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect(old.state.money).toBe(s.money);
    expect(old.state.depth).toBe(s.depth);
    expect(old.state.machines).toEqual(s.machines);
    // 古いページから見ても、新しい欄は残ったまま（そのまま書き戻しても消えない）
    expect((old.state.cat as unknown as { nextFindAt: number }).nextFindAt).toBe(s.cat.nextFindAt);
    expect((old.state as unknown as { guide: unknown }).guide).toEqual(s.guide);
  });

  it("loads a real v1 save (written by 7559537) with its progress intact", () => {
    const text = JSON.stringify(v1Save);
    const raw = JSON.parse(v1Save.data);
    const r = decode(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.savedAt).toBe(v1Save.savedAt);
    expect(r.tab).toBeNull();
    const s = r.state;
    for (const k of ["money", "earnedThisRun", "earnedAllTime", "depth", "oreMinedAllTime"])
      expect(s[k as keyof typeof s]).toBe(raw[k]);
    expect(s.machines).toEqual(raw.machines);
    expect(s.upgrades).toEqual(raw.upgrades);
    expect(s.achievements).toEqual(raw.achievements);
    expect(s.cat.points).toBe(raw.cat.points);
    expect(s.blueprints).toEqual(raw.blueprints);
    expect(s.stats).toEqual(raw.stats);
    // 版1になかった欄は、セーブの時計から決める
    expect(s.cat.nextFindAt).toBe(raw.now + BALANCE.catFindIntervalMs[0]);
    expect(s.version).toBe(SAVE_VERSION);
    // 案内の欄は無かった → 最初から。ただし遊び込んだセーブなので、読み込むと黙って済む（何も出さない）
    expect(raw.guide).toBeUndefined();
    expect(s.guide).toEqual({ step: "dig", hidden: false, closeAt: 0 });
    // その状態でゲームが動く
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(1) });
    expect(g.state.guide.step).toBe(GUIDE_FINISHED);
    expect(guideLine(g.state)).toBeNull();
    g.advance(raw.now + 10_000);
    expect(Number.isFinite(g.state.money)).toBe(true);
  });

  it("still loads a save written while the version was briefly 2 (same format)", () => {
    const s = played();
    const data = JSON.stringify({ ...s, version: 2 });
    const text = JSON.stringify({
      app: "underground-factory",
      v: 2,
      savedAt: 9,
      sum: checksum(data),
      data,
      tab: "t",
    });
    const r = decode(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.money).toBe(s.money);
    expect(r.state.cat.nextFindAt).toBe(s.cat.nextFindAt);
    expect(r.state.version).toBe(SAVE_VERSION);
  });

  it("defaults a missing or broken cat.nextFindAt instead of rejecting the save", () => {
    const s = newGame(50) as unknown as { cat: Record<string, unknown> };
    s.cat.nextFindAt = "soon";
    const data = JSON.stringify(s);
    const text = JSON.stringify({
      app: "underground-factory",
      v: 1,
      savedAt: 50,
      sum: checksum(data),
      data,
    });
    const r = decode(text);
    expect(r.ok && r.state.cat.nextFindAt).toBe(50 + BALANCE.catFindIntervalMs[0]);
  });

  it("marks saves with the balance revision: new games current, v1 saves 0, brief v2 saves current", () => {
    expect(newGame(1).balanceRev).toBe(BALANCE_REV);
    const r1 = decode(encode(newGame(1), 1));
    expect(r1.ok && r1.state.balanceRev).toBe(BALANCE_REV);
    // 調整より前の v1 セーブには印がない → 0（一度だけお知らせを出す）
    const v1 = decode(JSON.stringify(v1Save));
    expect(v1.ok && v1.state.balanceRev).toBe(0);
    // 版2を書いたのは調整後の版だけ
    const s = played() as unknown as Record<string, unknown>;
    delete s.balanceRev;
    const data = JSON.stringify({ ...s, version: 2 });
    const text = JSON.stringify({
      app: "underground-factory",
      v: 2,
      savedAt: 9,
      sum: checksum(data),
      data,
    });
    const v2 = decode(text);
    expect(v2.ok && v2.state.balanceRev).toBe(BALANCE_REV);
    // 印は古いページを通っても消えない
    const old = decodeV1(encode(newGame(1), 1));
    expect(old.ok && (old.state as unknown as { balanceRev: number }).balanceRev).toBe(BALANCE_REV);
  });

  it("keeps the guide's progress and defaults a missing or broken one", () => {
    const s = newGame(10);
    s.guide = { step: "depot", hidden: true, closeAt: 0 };
    const back = decode(encode(s, 10));
    expect(back.ok && back.state.guide).toEqual({ step: "depot", hidden: true, closeAt: 0 });
    for (const broken of [undefined, null, "x", { step: -1, hidden: false }, { step: 1 }]) {
      const raw = newGame(20) as unknown as Record<string, unknown>;
      raw.guide = broken;
      const data = JSON.stringify(raw);
      const text = JSON.stringify({
        app: "underground-factory",
        v: 1,
        savedAt: 20,
        sum: checksum(data),
        data,
      });
      const r = decode(text);
      expect(r.ok && r.state.guide).toEqual({ step: "dig", hidden: false, closeAt: 0 });
    }
  });

  it("a save from before the guide, taken after a relocation, shows no guide", () => {
    // 移転は stats と猫を残すので、クリックも餌も済んでいて機械だけが無い
    const raw = newGame(30) as unknown as Record<string, unknown> & ReturnType<typeof newGame>;
    raw.stats.clicks = 900;
    raw.stats.relocations = 1;
    raw.cat.lastFedAt = 20;
    raw.blueprints = { total: 4, unspent: 4, upgrades: [] };
    delete (raw as Record<string, unknown>).guide;
    const data = JSON.stringify(raw);
    const text = JSON.stringify({
      app: "underground-factory",
      v: 1,
      savedAt: 30,
      sum: checksum(data),
      data,
    });
    const r = decode(text);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const g = new Game({ content: CONTENT, state: r.state, rng: seededRng(1) });
    expect(g.state.guide.step).toBe(GUIDE_FINISHED);
    expect(guideLine(g.state)).toBeNull();
  });

  it("converts the numeric step written before the guide used step ids", () => {
    const raw = newGame(40) as unknown as Record<string, unknown>;
    raw.guide = { step: 1, hidden: true, closeAt: 0 };
    const data = JSON.stringify(raw);
    const text = JSON.stringify({
      app: "underground-factory",
      v: 1,
      savedAt: 40,
      sum: checksum(data),
      data,
    });
    const r = decode(text);
    expect(r.ok && r.state.guide).toEqual({ step: "drill", hidden: true, closeAt: 0 });
  });
});
