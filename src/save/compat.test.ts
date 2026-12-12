import { describe, expect, it } from "vite-plus/test";
import { BALANCE, CONTENT } from "../content";
import { Game, seededRng } from "../core/game";
import { GUIDE_FINISHED, guideLine } from "../core/guide";
import { newGame } from "../core/state";
import { BALANCE_REV, SAVE_VERSION } from "../core/types";
import { unpackMachines as unpackEb07498 } from "./__fixtures__/eb07498-compact";
import { isGameState as isGameStateEb07498 } from "./__fixtures__/eb07498-shape";
import { decode as decodeV1 } from "./__fixtures__/v1-decoder";
import v1Save from "./__fixtures__/v1-save.json";
import { mergeMachines } from "../core/actions";
import { computeRates } from "../core/rates";
import { layoutWorld } from "../render/world";
import { machineInfo } from "../ui/machine-info";
import { packMachines, unpackMachines } from "./compact";
import {
  decode as decodeEb07498,
  isNewerVersion as isNewerEb07498,
} from "./__fixtures__/eb07498-serialize";
import { LocalSaveStore as LocalSaveStoreEb07498 } from "./__fixtures__/eb07498-storage";
import {
  checksum,
  COMPACT_VERSION,
  decode,
  encode,
  isNewerVersion,
  NEWEST_READABLE_VERSION,
  TIERED_COMPACT_VERSION,
} from "./serialize";
import { LocalSaveStore, MAIN_SAVE_KEY } from "./storage";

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
    // 版1になかった記録（Ruling BC）は 0
    expect(s.stats).toEqual({
      ...raw.stats,
      awayMs: 0,
      awayLongestMs: 0,
      awayEarned: 0,
      runPlayMs: 0,
      runAwayMs: 0,
    });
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

describe("layer settings in saves (no version bump, new top-level field)", () => {
  /** オーバークロックとモジュールのある工場（岩盤まで掘った）。 */
  function withSettings() {
    const s = played();
    s.money = 1e12;
    s.depth = 60;
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(5) });
    expect(g.setOverclock("bedrock", true)).toBe(true);
    expect(g.buySlot("topsoil")).toBe(true);
    expect(g.buySlot("topsoil")).toBe(true);
    expect(g.setModule("topsoil", 0, "prod")).toBe(true);
    expect(g.setModule("topsoil", 1, "speed")).toBe(true);
    expect(s.layerSettings).toEqual({
      bedrock: { overclock: true, slots: 0, modules: [] },
      topsoil: { overclock: false, slots: 2, modules: ["prod", "speed"] },
    });
    return s;
  }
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

  it("the OLD v1 decoder accepts it, and writing its state back keeps the settings", () => {
    const s = withSettings();
    const text = encode(s, 5_000, "tab");
    expect(JSON.parse(text).v).toBe(1);
    const old = decodeV1(text);
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect(old.state.money).toBe(s.money);
    const back = JSON.parse(JSON.stringify(old.state)) as typeof s;
    expect(back.layerSettings).toEqual(s.layerSettings);
    const again = decode(envelope(back));
    expect(again.ok && again.state.layerSettings).toEqual(s.layerSettings);
  });

  it("the shape check of eb07498 accepts it too, compact or not", () => {
    const s = withSettings();
    for (const compact of [false, true]) {
      const env = JSON.parse(encode(s, 5_000, "tab", { compact }));
      const data = JSON.parse(env.data);
      if (compact) {
        data.machines = unpackEb07498(data.machineGroups);
        delete data.machineGroups;
      }
      expect(data.layerSettings).toEqual(s.layerSettings);
      expect(isGameStateEb07498(data)).toBe(true);
    }
  });

  it("the verbatim eb07498 decoder reads it, plain (v1) and compact (v3), keeping the settings", () => {
    const s = withSettings();
    for (const compact of [false, true]) {
      const text = encode(s, 5_000, "tab", { compact });
      expect(JSON.parse(text).v).toBe(compact ? COMPACT_VERSION : 1);
      expect(isNewerEb07498(text)).toBe(false);
      const old = decodeEb07498(text);
      expect(old.ok).toBe(true);
      if (!old.ok) return;
      expect(old.state.machines).toEqual(s.machines);
      expect(old.state.layerSettings).toEqual(s.layerSettings);
    }
  });

  it("reads it back unchanged, plain and compact", () => {
    const s = withSettings();
    for (const compact of [false, true]) {
      expect(decode(encode(s, 5_000, "tab", { compact }))).toEqual({
        ok: true,
        state: s,
        savedAt: 5_000,
        tab: "tab",
      });
    }
    // まとめた機械もある短い形（版4）も
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(6) });
    g.buyMachines("belt", "topsoil", 12);
    expect(g.mergeMachines("belt", "topsoil", 2, 1)).toBe(1);
    const v4 = encode(s, 9, "t", { compact: true });
    expect(JSON.parse(v4).v).toBe(TIERED_COMPACT_VERSION);
    expect(decode(v4)).toEqual({ ok: true, state: s, savedAt: 9, tab: "t" });
  });

  it("fills {} for saves from before the settings (the real v1 save, v1 and v2 saves without it)", () => {
    const v1 = decode(JSON.stringify(v1Save));
    expect(v1.ok && v1.state.layerSettings).toEqual({});
    const raw = played() as unknown as Record<string, unknown>;
    delete raw.layerSettings;
    for (const v of [1, 2, 3]) {
      const r = decode(envelope(raw, v));
      expect(r.ok && r.state.layerSettings).toEqual({});
    }
  });

  it("fixes or drops malformed layers one by one instead of rejecting the save", () => {
    const s = played();
    const layerSettings = JSON.parse(`{
      "topsoil": { "overclock": true, "slots": 2, "modules": ["speed", "eff"] },
      "bedrock": { "overclock": "yes", "slots": 1, "modules": ["warp", "prod", "speed"] },
      "iron": { "slots": 3, "modules": ["speed"] },
      "gold": { "overclock": false, "slots": 1.5, "modules": "speed" },
      "lake": null,
      "magma": [1, 2],
      "ruins": "overclock",
      "__proto__": { "overclock": true, "slots": 2, "modules": ["speed"] }
    }`);
    const r = decode(envelope({ ...s, layerSettings }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.layerSettings).toEqual({
      topsoil: { overclock: true, slots: 2, modules: ["speed", "eff"] },
      bedrock: { overclock: false, slots: 1, modules: ["prod"] },
      iron: { overclock: false, slots: 0, modules: [] },
      gold: { overclock: false, slots: 0, modules: [] },
    });
    expect(Object.getPrototypeOf(r.state.layerSettings)).toBe(Object.prototype);
    expect(r.state.money).toBe(s.money);
    // 欄そのものが壊れていても {} にする
    for (const bad of [null, 3, "x", [{ overclock: true }]]) {
      const r2 = decode(envelope({ ...s, layerSettings: bad }));
      expect(r2.ok && r2.state.layerSettings).toEqual({});
    }
  });
});

describe("machine tiers in saves (no version bump, optional tier field)", () => {
  /** 改良型と上位型のある工場。 */
  function withTiers() {
    const s = played();
    s.money = 1e30;
    s.depth = 400;
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(3) });
    g.buyMachines("belt", "topsoil", 100);
    g.buyMachines("belt", "topsoil", 15);
    g.buyMachines("drill", "bedrock", 12);
    expect(mergeMachines(s, CONTENT, "belt", "topsoil", 2, 11)).toBe(11);
    expect(mergeMachines(s, CONTENT, "belt", "topsoil", 3, 1)).toBe(1);
    expect(mergeMachines(s, CONTENT, "drill", "bedrock", 2, 1)).toBe(1);
    expect(s.machines.filter((m) => m.tier === 2)).toHaveLength(2);
    expect(s.machines.filter((m) => m.tier === 3)).toHaveLength(1);
    return s;
  }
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

  it("the OLD v1 decoder accepts it, and writing its state back keeps the tiers", () => {
    const s = withTiers();
    const text = encode(s, 5_000, "tab");
    expect(JSON.parse(text).v).toBe(1);
    const old = decodeV1(text);
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect(old.state.machines).toEqual(s.machines);
    // 古いページは機械をそのまま通す：書き戻しても tier は消えない
    const back = JSON.parse(JSON.stringify(old.state)) as typeof s;
    expect(back.machines.filter((m) => m.tier === 2)).toHaveLength(2);
    expect(back.machines.filter((m) => m.tier === 3)).toHaveLength(1);
    const again = decode(envelope(back));
    expect(again.ok && again.state.machines).toEqual(s.machines);
  });

  it("the shape check of eb07498 accepts it too, and keeps the tiers when written back", () => {
    const s = withTiers();
    const data = JSON.parse(JSON.parse(encode(s, 5_000, "tab")).data);
    expect(isGameStateEb07498(data)).toBe(true);
    expect(JSON.parse(JSON.stringify(data)).machines).toEqual(s.machines);
  });

  it("reads it back unchanged, plain and compact", () => {
    const s = withTiers();
    expect(decode(encode(s, 5_000, "tab"))).toEqual({
      ok: true,
      state: s,
      savedAt: 5_000,
      tab: "tab",
    });
    const compact = encode(s, 5_000, "tab", { compact: true });
    expect(JSON.parse(compact).v).toBe(TIERED_COMPACT_VERSION);
    expect(JSON.parse(JSON.parse(compact).data).machineGroups).toBeDefined();
    expect(decode(compact)).toEqual({ ok: true, state: s, savedAt: 5_000, tab: "tab" });
  });

  it("compact rows carry the tier; a reader from before tiers rejects them instead of dropping it", () => {
    const s = withTiers();
    const groups = packMachines(s.machines)!;
    const tierRow = (g: (typeof groups)[number]) => (g.length - 2) % 3 === 1;
    expect(groups.filter(tierRow).map((g) => g.slice(0, 3))).toEqual([
      ["belt", "topsoil", 2],
      ["belt", "topsoil", 3],
      ["drill", "bedrock", 2],
    ]);
    expect(unpackMachines(groups)).toEqual(s.machines);
    // eb07498 の unpackMachines は知らない形の行を読まない（tier を落として 10台分を1台にしない）
    expect(unpackEb07498(groups)).toBeNull();
    // ティアの無いセーブは、その版もいままでどおり読める
    const plain = played();
    expect(unpackEb07498(packMachines(plain.machines)!)).toEqual(plain.machines);
  });

  it("a missing tier is 1; an invalid tier becomes 1 instead of rejecting the save", () => {
    const s = withTiers();
    const raw = JSON.parse(JSON.stringify(s));
    const bad = [0, 1, 4, "2", null, 2.5, -3, { n: 2 }];
    bad.forEach((tier, i) => (raw.machines[i].tier = tier));
    const r = decode(envelope(raw));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    for (let i = 0; i < bad.length; i++) expect("tier" in r.state.machines[i]!).toBe(false);
    expect(r.state.machines.slice(bad.length)).toEqual(s.machines.slice(bad.length));
    // 短い形の行のティアがおかしくても、ふつうの機械として読む
    const groups = packMachines(s.machines)!;
    const row = groups.find((g) => (g.length - 2) % 3 === 1 && g[2] === 3)!;
    row[2] = 7;
    const back = unpackMachines(groups)!;
    expect(back.filter((m) => m.tier === 3)).toHaveLength(0);
    expect(back).toHaveLength(s.machines.length);
  });
});

describe("Ruling AP: a compact save with tiered machines is envelope version 4", () => {
  function tiered() {
    const s = played();
    s.money = 1e30;
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(4) });
    g.buyMachines("belt", "topsoil", 12);
    expect(g.mergeMachines("belt", "topsoil", 2, 1)).toBe(1);
    return s;
  }
  const mem = () => {
    const m = new Map<string, string>();
    return {
      m,
      get: (k: string) => m.get(k) ?? null,
      set: (k: string, v: string) => void m.set(k, v),
    };
  };

  it("writes 4 for compact with tiers, 3 for compact without, 1 for plain (tiers kept in the field)", () => {
    expect(COMPACT_VERSION).toBe(3);
    expect(TIERED_COMPACT_VERSION).toBe(4);
    expect(NEWEST_READABLE_VERSION).toBe(4);
    const s = tiered();
    const v4 = encode(s, 9, "t", { compact: true });
    expect(JSON.parse(v4).v).toBe(4);
    expect(JSON.parse(JSON.parse(v4).data).machineGroups).toBeDefined();
    expect(decode(v4)).toEqual({ ok: true, state: s, savedAt: 9, tab: "t" });
    const plainState = played();
    const v3 = encode(plainState, 9, "t", { compact: true });
    expect(JSON.parse(v3).v).toBe(3);
    expect(decode(v3)).toEqual({ ok: true, state: plainState, savedAt: 9, tab: "t" });
    const v1 = encode(s, 9, "t");
    expect(JSON.parse(v1).v).toBe(1);
    expect(
      JSON.parse(JSON.parse(v1).data).machines.some((m: { tier?: number }) => m.tier === 2),
    ).toBe(true);
  });

  it("this build reads 4 and does not see it as newer; it still guards against 5", () => {
    const v4 = encode(tiered(), 9, "t", { compact: true });
    expect(isNewerVersion(v4)).toBe(false);
    const kv = mem();
    kv.set(MAIN_SAVE_KEY, v4);
    const st = new LocalSaveStore(kv);
    expect(st.hasNewerSave()).toBe(false);
    expect(st.load()?.machines.some((m) => m.tier === 2)).toBe(true);
    const v5 = JSON.stringify({ ...JSON.parse(v4), v: 5 });
    expect(isNewerVersion(v5)).toBe(true);
  });

  it("a build whose newest readable is 3 (eb07498, with the guard) sees 4 as newer and writes nothing", () => {
    const v4 = encode(tiered(), 9, "t", { compact: true });
    expect(isNewerEb07498(v4)).toBe(true);
    expect(decodeEb07498(v4)).toEqual({ ok: false, reason: "version" });
    const kv = mem();
    kv.set(MAIN_SAVE_KEY, v4);
    const st = new LocalSaveStoreEb07498(kv);
    expect(st.hasNewerSave()).toBe(true);
    expect(() => st.save(encode(newGame(1), 10))).toThrow();
    expect(kv.get(MAIN_SAVE_KEY)).toBe(v4);
    // 版3（まとめた機械の無い短い形）は、その版もいままでどおり読む
    const v3 = encode(played(), 9, "t", { compact: true });
    expect(isNewerEb07498(v3)).toBe(false);
    expect(decodeEb07498(v3).ok).toBe(true);
  });
});

describe("ore processing in saves (I1: no version bump, new machine types and ids)", () => {
  const NEW_TYPES = [
    "crusher",
    "washer",
    "chem-plant",
    "crystallizer",
    "pump",
    "extractor",
    "catalyst-rig",
  ];
  /** 2回目の工場：鉱石処理の研究と、全部の段と材料の機械、改良型の粉砕機、処理のスペシャル。 */
  function withProcess() {
    const s = played();
    s.money = 1e40;
    s.depth = 1300;
    s.stats.relocations = 1;
    s.blueprints.upgrades.push("bp-ore-lab");
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(7) });
    expect(g.buyMachines("drill", "bedrock", 20)).toBe(20);
    expect(g.buyMachines("crusher", "bedrock", 12)).toBe(12);
    for (const [t, l] of [
      ["washer", "bedrock"],
      ["chem-plant", "bedrock"],
      ["crystallizer", "bedrock"],
      ["pump", "lake"],
      ["extractor", "magma"],
      ["catalyst-rig", "ruins"],
    ] as const)
      expect(g.buyMachine(t, l)).toBe(true);
    expect(g.mergeMachines("crusher", "bedrock", 2, 1)).toBe(1);
    s.achievements.push("process-1", "process-5");
    s.fever.specials = [{ stage: "process", mul: 2, endsAt: s.now + 60_000 }];
    return s;
  }
  const newOnes = <M extends { type: string }>(s: { machines: M[] }): M[] =>
    s.machines.filter((m) => NEW_TYPES.includes(m.type));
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

  it("the OLD v1 decoder accepts it, and writing its state back keeps the machines and the ids", () => {
    const s = withProcess();
    expect(newOnes(s).length).toBeGreaterThan(5);
    const text = encode(s, 5_000, "tab");
    expect(JSON.parse(text).v).toBe(1);
    const old = decodeV1(text);
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect(old.state.machines).toEqual(s.machines);
    const back = JSON.parse(JSON.stringify(old.state)) as typeof s;
    expect(back.blueprints.upgrades).toContain("bp-ore-lab");
    expect(back.achievements).toEqual(expect.arrayContaining(["process-1", "process-5"]));
    const again = decode(envelope(back));
    expect(again.ok && again.state.machines).toEqual(s.machines);
  });

  it("the eb07498 shape check and its verbatim decoder accept it, plain (v1) and compact", () => {
    const s = withProcess();
    expect(isGameStateEb07498(JSON.parse(JSON.parse(encode(s, 5_000, "tab")).data))).toBe(true);
    // まとめた機械の無い形（版1・版3）は、その版がそのまま読む（知らない種類も落とさない）
    const plain = withProcess();
    plain.machines = plain.machines.filter((m) => m.tier === undefined);
    for (const compact of [false, true]) {
      const text = encode(plain, 5_000, "tab", { compact });
      expect(JSON.parse(text).v).toBe(compact ? COMPACT_VERSION : 1);
      expect(isNewerEb07498(text)).toBe(false);
      const old = decodeEb07498(text);
      expect(old.ok).toBe(true);
      if (!old.ok) return;
      expect(old.state.machines).toEqual(plain.machines);
      expect(newOnes(old.state)).toEqual(newOnes(plain));
    }
  });

  it("reads it back unchanged, plain and compact (v4 with the merged crushers)", () => {
    const s = withProcess();
    for (const compact of [false, true]) {
      const text = encode(s, 5_000, "tab", { compact });
      if (compact) expect(JSON.parse(text).v).toBe(TIERED_COMPACT_VERSION);
      expect(decode(text)).toEqual({ ok: true, state: s, savedAt: 5_000, tab: "tab" });
    }
  });

  // これは「いまのコード」に、処理の無い内容を渡したときの強さを見るテスト（知らない種類を飛ばす道筋が
  // いまも残っていること）。本当の古いページの確かめは、上の v1 / eb07498 の写し（__fixtures__）と、
  // 945d80c・431c526 のコードを読んだ結果（ore-report.md の「Old-reader check」）。
  it("a page whose content has no processing (an older page) runs, ignores the new machines and keeps them", () => {
    const s = withProcess();
    const old = {
      ...CONTENT,
      machines: CONTENT.machines.filter((m) => !NEW_TYPES.includes(m.id)),
      blueprintUpgrades: CONTENT.blueprintUpgrades.filter((u) => u.id !== "bp-ore-lab"),
      achievements: CONTENT.achievements.filter((a) => !a.id.startsWith("process-")),
    };
    const loaded = decode(encode(s, 5_000, "tab"));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const st = loaded.state;
    const r = computeRates(st, old);
    expect(Number.isFinite(r.moneyPerSec)).toBe(true);
    // 知らない機械は数えない（処理の倍率も無い）
    expect(r.lines.every((l) => l.process === undefined)).toBe(true);
    const lay = layoutWorld(st, old);
    for (const m of newOnes(st)) expect(lay.slots.has(m.id)).toBe(false);
    for (const m of newOnes(st)) {
      expect(machineInfo(st, old, { type: m.type, layer: m.layer })).toBeNull();
    }
    const g = new Game({ content: old, state: st, rng: seededRng(8) });
    expect(() => g.advance(10_000)).not.toThrow();
    expect(newOnes(g.state)).toEqual(newOnes(s));
    // 書き戻しても残る（次に新しいページで開けば、また動く）
    const back = decode(encode(g.state, 6_000, "tab", { compact: true }));
    expect(back.ok && newOnes(back.state)).toEqual(newOnes(s));
    expect(back.ok && back.state.blueprints.upgrades).toContain("bp-ore-lab");
  });
});

describe("play and away statistics in saves (Ruling BC: no version bump, new stats keys)", () => {
  const NEW_KEYS = ["awayMs", "awayLongestMs", "awayEarned", "runPlayMs", "runAwayMs"] as const;
  /** 遊んで、放置して、移転のあとも遊んだ工場（新しい記録がどれも 0 でない）。 */
  function withStats() {
    const s = played();
    Object.assign(s.stats, {
      playMs: 9_000_000,
      awayMs: 30_000_000,
      awayLongestMs: 20_000_000,
      awayEarned: 123_456.5,
      runPlayMs: 4_000_000,
      runAwayMs: 10_000_000,
    });
    return s;
  }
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
  const mem = () => {
    const m = new Map<string, string>();
    return {
      get: (k: string) => m.get(k) ?? null,
      set: (k: string, v: string) => void m.set(k, v),
    };
  };
  const zeros = Object.fromEntries(NEW_KEYS.map((k) => [k, 0]));

  it("the OLD v1 decoder accepts a save written by this build, and writing it back keeps the stats", () => {
    const s = withStats();
    const text = encode(s, 5_000, "tab");
    expect(JSON.parse(text).v).toBe(1);
    const old = decodeV1(text);
    expect(old.ok).toBe(true);
    if (!old.ok) return;
    expect(old.state.stats).toEqual(s.stats);
    const back = JSON.parse(JSON.stringify(old.state)) as typeof s;
    const again = decode(envelope(back));
    expect(again.ok && again.state.stats).toEqual(s.stats);
  });

  it("the shape check of eb07498 accepts it, plain and compact", () => {
    const s = withStats();
    for (const compact of [false, true]) {
      const data = JSON.parse(JSON.parse(encode(s, 5_000, "tab", { compact })).data);
      if (compact) {
        data.machines = unpackEb07498(data.machineGroups);
        delete data.machineGroups;
      }
      expect(data.stats).toEqual(s.stats);
      expect(isGameStateEb07498(data)).toBe(true);
    }
  });

  it("the verbatim eb07498 decoder and storage read it, plain (v1) and compact (v3), keeping the stats", () => {
    const s = withStats();
    for (const compact of [false, true]) {
      const text = encode(s, 5_000, "tab", { compact });
      expect(JSON.parse(text).v).toBe(compact ? COMPACT_VERSION : 1);
      expect(isNewerEb07498(text)).toBe(false);
      const old = decodeEb07498(text);
      expect(old.ok && old.state.stats).toEqual(s.stats);
      const kv = mem();
      kv.set(MAIN_SAVE_KEY, text);
      const st = new LocalSaveStoreEb07498(kv);
      expect(st.hasNewerSave()).toBe(false);
      expect(st.load()?.stats).toEqual(s.stats);
      // その版のページが書き直しても消えない
      st.save(text);
      expect(kv.get(MAIN_SAVE_KEY)).toBe(text);
    }
  });

  it("reads it back unchanged: plain (v1), compact (v3) and compact with merged machines (v4)", () => {
    const s = withStats();
    for (const compact of [false, true]) {
      expect(decode(encode(s, 5_000, "tab", { compact }))).toEqual({
        ok: true,
        state: s,
        savedAt: 5_000,
        tab: "tab",
      });
    }
    const g = new Game({ content: CONTENT, state: s, rng: seededRng(7) });
    s.money = 1e30;
    g.buyMachines("belt", "topsoil", 12);
    expect(g.mergeMachines("belt", "topsoil", 2, 1)).toBe(1);
    const v4 = encode(s, 9, "t", { compact: true });
    expect(JSON.parse(v4).v).toBe(TIERED_COMPACT_VERSION);
    expect(decode(v4)).toEqual({ ok: true, state: s, savedAt: 9, tab: "t" });
  });

  it("fills 0 for saves from before the new stats (the real v1 save, v1/v2/v3/v4 saves without them)", () => {
    const v1 = decode(JSON.stringify(v1Save));
    expect(v1.ok).toBe(true);
    if (!v1.ok) return;
    const old = JSON.parse(v1Save.data).stats;
    expect(v1.state.stats).toEqual({ ...old, ...zeros });
    const raw = withStats() as unknown as { stats: Record<string, unknown> };
    for (const k of NEW_KEYS) delete raw.stats[k];
    for (const v of [1, 2]) {
      const r = decode(envelope(raw, v));
      expect(r.ok && r.state.stats).toMatchObject({ ...zeros, playMs: 9_000_000 });
    }
    // 短い形（machineGroups）で、新しい記録の無いもの
    for (const v of [COMPACT_VERSION, TIERED_COMPACT_VERSION]) {
      const { machines, ...rest } = raw as unknown as {
        machines: Parameters<typeof packMachines>[0];
      };
      const r = decode(envelope({ ...rest, machineGroups: packMachines(machines) }, v));
      expect(r.ok && r.state.stats).toMatchObject({ ...zeros, playMs: 9_000_000 });
    }
  });

  it("a broken new stat (negative, null, a string, too big for a number) becomes 0 instead of losing the save", () => {
    const base = withStats();
    // JSON に書ける壊れ方：負の数・null・文字列・オブジェクト・数として大きすぎる 1e400（読むと Infinity）
    for (const bad of [-1, null, "5", {}, "BIG"]) {
      for (const k of NEW_KEYS) {
        const raw = JSON.parse(JSON.stringify(base));
        raw.stats[k] = bad;
        const data = JSON.stringify(raw).replace('"BIG"', "1e400");
        const text = JSON.stringify({
          app: "underground-factory",
          v: 1,
          savedAt: 1,
          sum: checksum(data),
          data,
        });
        const r = decode(text);
        expect(r.ok, `${k}=${JSON.stringify(bad)}`).toBe(true);
        if (!r.ok) continue;
        expect(r.state.stats[k]).toBe(0);
        expect(r.state.stats.playMs).toBe(9_000_000);
      }
    }
  });
});
