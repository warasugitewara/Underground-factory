import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { Game, seededRng } from "../core/game";
import { GUIDE_FINISHED, guideLine } from "../core/guide";
import { newGame } from "../core/state";
import { BALANCE_REV, SAVE_VERSION } from "../core/types";
import { isGameState as isGameStateEb07498 } from "./__fixtures__/eb07498-shape";
import { decode as decodeV1 } from "./__fixtures__/v1-decoder";
import v1Save from "./__fixtures__/v1-save.json";
import { checksum, COMPACT_VERSION, decode, encode } from "./serialize";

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

describe("stage specials in saves (no version bump)", () => {
  /** 工程スペシャルとほかのフィーバーが効いているあいだのセーブ。 */
  function withSpecial() {
    const s = played();
    s.fever.active = [{ kind: "frenzy", endsAt: s.now + 40_000 }];
    s.fever.specials = [{ stage: "transport", mul: 2.3, endsAt: s.now + 20_000 }];
    return s;
  }
  /** data を書き換えた、版 v の封筒。 */
  function envelope(data: unknown, v = 1): string {
    const text = JSON.stringify(data);
    return JSON.stringify({
      app: "underground-factory",
      v,
      savedAt: 1,
      sum: checksum(text),
      data: text,
    });
  }

  it("the OLD v1 decoder accepts a save written while a special is active, and keeps it", () => {
    const s = withSpecial();
    const text = encode(s, 5_000, "tab");
    expect(JSON.parse(text).v).toBe(1);
    // 古いページは fever.active の種類を3つしか知らない：スペシャルは別の欄にある
    expect(JSON.parse(JSON.parse(text).data).fever.active).toEqual([
      { kind: "frenzy", endsAt: s.now + 40_000 },
    ]);
    const old = decodeV1(text);
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect(old.state.money).toBe(s.money);
    expect((old.state.fever as unknown as { specials: unknown }).specials).toEqual(
      s.fever.specials,
    );
  });

  it("the shape check of the build before specials (eb07498) accepts it too, compact or not", () => {
    const s = withSpecial();
    for (const compact of [false, true]) {
      const env = JSON.parse(encode(s, 5_000, "tab", { compact }));
      const data = JSON.parse(env.data);
      if (compact) {
        data.machines = s.machines; // 短い形の機械のまとめは、その版も同じ unpackMachines で開く
        delete data.machineGroups;
      }
      expect(isGameStateEb07498(data)).toBe(true);
    }
  });

  it("reads it back with the special", () => {
    const s = withSpecial();
    const r = decode(encode(s, 5_000, "tab"));
    expect(r.ok && r.state).toEqual(s);
  });

  it("fills [] for saves from before specials (the real v1 save, a v2 save, a v1 save without it)", () => {
    const v1 = decode(JSON.stringify(v1Save));
    expect(v1.ok && v1.state.fever.specials).toEqual([]);
    const raw = played() as unknown as { fever: Record<string, unknown> };
    delete raw.fever.specials;
    for (const v of [1, 2]) {
      const r = decode(envelope(raw, v));
      expect(r.ok && r.state.fever.specials).toEqual([]);
    }
  });

  it("drops malformed specials one by one instead of rejecting the save", () => {
    const s = played();
    const good = { stage: "mine", mul: 2, endsAt: s.now + 9_000 };
    const raw = {
      ...s,
      fever: {
        ...s.fever,
        specials: [
          good,
          null,
          "mine",
          { stage: "cat", mul: 2, endsAt: 1 }, // 猫は工程スペシャルにならない
          { stage: "warp", mul: 2, endsAt: 1 },
          { stage: "ship", mul: "2", endsAt: 1 },
          { stage: "ship", mul: 0, endsAt: 1 },
          { stage: "ship", mul: 2 },
          { stage: "ship", mul: 2, endsAt: Infinity },
        ],
      },
    };
    const r = decode(envelope(raw));
    expect(r.ok).toBe(true);
    expect(r.ok && r.state.fever.specials).toEqual([good]);
    // 欄そのものが壊れていても [] にする
    const r2 = decode(envelope({ ...s, fever: { ...s.fever, specials: { stage: "mine" } } }));
    expect(r2.ok && r2.state.fever.specials).toEqual([]);
    expect(r2.ok && r2.state.money).toBe(s.money);
  });

  it("round-trips through the compact format", () => {
    const s = withSpecial();
    const text = encode(s, 7, "t", { compact: true });
    expect(JSON.parse(text).v).toBe(COMPACT_VERSION);
    expect(JSON.parse(JSON.parse(text).data).fever.specials).toEqual(s.fever.specials);
    const r = decode(text);
    expect(r).toEqual({ ok: true, state: s, savedAt: 7, tab: "t" });
  });
});

describe("kitten upgrades in saves (no version bump, no new field)", () => {
  /** 子猫の強化を持っている、実績の多いセーブ。 */
  function withKittens() {
    const s = played();
    s.achievements = CONTENT.achievements.slice(0, 25).map((a) => a.id);
    s.upgrades.push("kitten-1", "kitten-2", "kitten-3", "kitten-4", "kitten-5");
    return s;
  }

  it("the OLD v1 decoder accepts it and keeps the kitten ids", () => {
    const s = withKittens();
    const text = encode(s, 5_000, "tab");
    expect(JSON.parse(text).v).toBe(1);
    const old = decodeV1(text);
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect(old.state.upgrades).toEqual(s.upgrades);
    expect(old.state.achievements).toEqual(s.achievements);
  });

  it("the shape check of eb07498 accepts it too, compact or not", () => {
    const s = withKittens();
    for (const compact of [false, true]) {
      const env = JSON.parse(encode(s, 5_000, "tab", { compact }));
      const data = JSON.parse(env.data);
      if (compact) {
        data.machines = s.machines;
        delete data.machineGroups;
      }
      expect(data.upgrades).toEqual(s.upgrades);
      expect(isGameStateEb07498(data)).toBe(true);
    }
  });

  it("reads it back unchanged, plain and compact", () => {
    const s = withKittens();
    expect(decode(encode(s, 5_000, "tab"))).toEqual({
      ok: true,
      state: s,
      savedAt: 5_000,
      tab: "tab",
    });
    expect(decode(encode(s, 5_000, "tab", { compact: true }))).toEqual({
      ok: true,
      state: s,
      savedAt: 5_000,
      tab: "tab",
    });
  });
});
