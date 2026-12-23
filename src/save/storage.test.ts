import "fake-indexeddb/auto";
import { describe, it, expect } from "vite-plus/test";
import {
  BEFORE_RESET_KEY,
  LocalSaveStore,
  createIndexedDbSnapshots,
  loadBest,
  newerSaveExists,
  slotIsAhead,
  type KeyValue,
} from "./storage";
import { encode } from "./serialize";
import { newGame } from "../core/state";

function mem(): KeyValue & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
}

describe("LocalSaveStore", () => {
  it("saves and loads", () => {
    const st = new LocalSaveStore(mem());
    expect(st.load()).toBeNull();
    const g = newGame(1);
    g.money = 7;
    st.save(encode(g, 1));
    expect(st.load()?.money).toBe(7);
  });

  it("falls back to prev when main is corrupted", () => {
    const kv = mem();
    const st = new LocalSaveStore(kv);
    const a = newGame(1);
    a.money = 1;
    const b = newGame(1);
    b.money = 2;
    st.save(encode(a, 1));
    st.save(encode(b, 2));
    expect(st.load()?.money).toBe(2);
    kv.set("ugf.save.main", "garbage{");
    expect(st.load()?.money).toBe(1);
  });

  it("does not clobber a good prev with a corrupted main", () => {
    const kv = mem();
    const st = new LocalSaveStore(kv);
    const a = newGame(1);
    a.money = 1;
    st.save(encode(a, 1));
    st.save(encode(a, 2));
    kv.set("ugf.save.main", "garbage{");
    st.save(encode(a, 3));
    expect(kv.get("ugf.save.prev")).not.toBe("garbage{");
    kv.set("ugf.save.main", "garbage{");
    expect(st.load()?.money).toBe(1);
  });

  it("returns null when both are unreadable", () => {
    const kv = mem();
    kv.set("ugf.save.main", "x");
    kv.set("ugf.save.prev", "y");
    expect(new LocalSaveStore(kv).load()).toBeNull();
  });

  it("refuses to write text that does not decode (main stays as it was)", () => {
    const kv = mem();
    const st = new LocalSaveStore(kv);
    const g = newGame(1);
    st.save(encode(g, 1));
    const before = kv.get("ugf.save.main");
    expect(() => st.save("{broken")).toThrow();
    expect(kv.get("ugf.save.main")).toBe(before);
  });

  it("peekMain reads who wrote main and when", () => {
    const kv = mem();
    const st = new LocalSaveStore(kv);
    expect(st.peekMain()).toBeNull();
    st.save(encode(newGame(1), 77, "tab-x"));
    expect(st.peekMain()).toEqual({ savedAt: 77, tab: "tab-x" });
    kv.set("ugf.save.main", encode(newGame(1), 78));
    expect(st.peekMain()).toEqual({ savedAt: 78, tab: null });
    kv.set("ugf.save.main", "junk");
    expect(st.peekMain()).toBeNull();
  });

  it("returns null when storage get throws", () => {
    const kv: KeyValue = {
      get: () => {
        throw new Error("denied");
      },
      set() {},
    };
    expect(new LocalSaveStore(kv).load()).toBeNull();
  });
});

/** 読み込むときの「いま」（どのテストのセーブよりも後）。 */
const NOW = 1_000_000;

describe("IndexedDB snapshots", () => {
  it("stores, lists newest first, returns latest and prunes to keep", async () => {
    const snaps = createIndexedDbSnapshots("t1", 3);
    expect(await snaps.latest()).toBeNull();
    for (let i = 1; i <= 5; i++) await snaps.put(`s${i}`, i * 10);
    expect((await snaps.list()).map((x) => x.at)).toEqual([50, 40, 30]);
    expect(await snaps.latest()).toBe("s5");
  });

  it("keeps the newest 10 unless told otherwise", async () => {
    const snaps = createIndexedDbSnapshots("t-default");
    for (let i = 1; i <= 12; i++) await snaps.put(`s${i}`, i);
    expect((await snaps.list()).map((x) => x.at)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  });

  it("loadBest uses the newest valid save of main, prev and snapshots, and says which", async () => {
    const snaps = createIndexedDbSnapshots("t2");
    const local = new LocalSaveStore(mem());
    expect(await loadBest(local, snaps, NOW)).toBeNull();
    const g = newGame(1);
    g.money = 99;
    await snaps.put(encode(g, 1), 1);
    expect(await loadBest(local, snaps, NOW)).toMatchObject({
      state: { money: 99 },
      source: "snapshot",
    });
    const l = newGame(1);
    l.money = 5;
    local.save(encode(l, 2));
    expect(await loadBest(local, snaps, NOW)).toMatchObject({
      state: { money: 5 },
      source: "main",
    });
  });

  it("loadBest prefers a newer snapshot over a stale main (I1)", async () => {
    const snaps = createIndexedDbSnapshots("t5");
    const local = new LocalSaveStore(mem());
    const old = newGame(1);
    old.money = 1;
    local.save(encode(old, 1_000));
    const newer = newGame(1);
    newer.money = 2;
    await snaps.put(encode(newer, 5_000), 5_000);
    expect(await loadBest(local, snaps, NOW)).toMatchObject({
      state: { money: 2 },
      source: "snapshot",
    });
  });

  it("loadBest prefers a newer prev over an older main and main on a tie", async () => {
    const kv = mem();
    const local = new LocalSaveStore(kv);
    const a = newGame(1);
    a.money = 1;
    const b = newGame(1);
    b.money = 2;
    kv.set("ugf.save.prev", encode(b, 9_000));
    kv.set("ugf.save.main", encode(a, 3_000));
    const none = createIndexedDbSnapshots("t6");
    expect(await loadBest(local, none, NOW)).toMatchObject({ state: { money: 2 }, source: "prev" });
    kv.set("ugf.save.main", encode(a, 9_000));
    expect(await loadBest(local, none, NOW)).toMatchObject({ state: { money: 1 }, source: "main" });
  });

  it("loadBest does not throw when snapshots fail", async () => {
    const bad = {
      put: async () => {},
      list: async () => [],
      all: async () => {
        throw new Error("x");
      },
      latest: async () => {
        throw new Error("x");
      },
    };
    expect(await loadBest(new LocalSaveStore(mem()), bad, NOW)).toBeNull();
  });

  it("loadBest skips a corrupt newest snapshot and uses an older valid one", async () => {
    const snaps = createIndexedDbSnapshots("t3");
    const g = newGame(1);
    g.money = 42;
    await snaps.put(encode(g, 1), 1);
    await snaps.put("corrupt", 2);
    expect((await loadBest(new LocalSaveStore(mem()), snaps, NOW))?.state.money).toBe(42);
  });

  it("loadBest falls to a snapshot when main and prev are both corrupt", async () => {
    const kv = mem();
    kv.set("ugf.save.main", "x");
    kv.set("ugf.save.prev", "y");
    const snaps = createIndexedDbSnapshots("t4");
    const g = newGame(1);
    g.money = 8;
    await snaps.put(encode(g, 1), 1);
    expect((await loadBest(new LocalSaveStore(kv), snaps, NOW))?.state.money).toBe(8);
  });

  it("loadBest ranks a save from more than a minute in the future below the rest (r1)", async () => {
    const kv = mem();
    const local = new LocalSaveStore(kv);
    const main = newGame(1);
    main.money = 1;
    local.save(encode(main, NOW - 5_000));
    const snaps = createIndexedDbSnapshots("t7");
    const ahead = newGame(1);
    ahead.money = 2;
    // 時計が進んでいたときのスナップショット（いまより 61 秒先）
    await snaps.put(encode(ahead, NOW + 61_000), NOW + 61_000);
    expect(await loadBest(local, snaps, NOW)).toMatchObject({
      state: { money: 1 },
      source: "main",
    });
    // 1 分以内の先なら、ふつうに新しいほうを使う
    const near = createIndexedDbSnapshots("t8");
    await near.put(encode(ahead, NOW + 59_000), NOW + 59_000);
    expect(await loadBest(local, near, NOW)).toMatchObject({ state: { money: 2 } });
  });

  it("loadBest still loads a future save when nothing else is readable, newest first", async () => {
    const snaps = createIndexedDbSnapshots("t9");
    const a = newGame(1);
    a.money = 3;
    const b = newGame(1);
    b.money = 4;
    await snaps.put(encode(a, NOW + 120_000), NOW + 120_000);
    await snaps.put(encode(b, NOW + 240_000), NOW + 240_000);
    expect(await loadBest(new LocalSaveStore(mem()), snaps, NOW)).toMatchObject({
      state: { money: 4 },
      source: "snapshot",
    });
  });

  it("loadBest reads main before its first await, so a peek just before it sees the same main (r2)", async () => {
    const kv = mem();
    const local = new LocalSaveStore(kv);
    const mine = newGame(1);
    mine.money = 1;
    local.save(encode(mine, 1_000, "earlier"));
    const peeked = local.peekMain();
    // スナップショットを待つあいだに、別のタブが本体を書く
    const slow = {
      put: async () => {},
      list: async () => [],
      latest: async () => null,
      all: async () => {
        const theirs = newGame(1);
        theirs.money = 2;
        kv.set("ugf.save.main", encode(theirs, 2_000, "other"));
        return [];
      },
    };
    const r = await loadBest(local, slow, NOW);
    expect(r?.state.money).toBe(1);
    expect(peeked).toEqual({ savedAt: 1_000, tab: "earlier" });
    // 書かれたあとの本体は peeked と違う → 自動セーブは別のタブに譲る
    expect(local.peekMain()).not.toEqual(peeked);
  });
});

describe("the before-reset slot (「はじめから」の直前の工場)", () => {
  it("keeps a valid save under its own key, apart from main and prev, and refuses junk", () => {
    const kv = mem();
    const local = new LocalSaveStore(kv);
    expect(local.beforeReset()).toBeNull();
    const old = newGame(1);
    old.money = 4321;
    local.saveBeforeReset(encode(old, 7_000));
    expect(local.beforeReset()).toMatchObject({ state: { money: 4321 }, savedAt: 7_000 });
    expect(() => local.saveBeforeReset("junk")).toThrow();
    expect(local.beforeReset()?.state.money).toBe(4321);
    // 本体の保存（何度でも）では消えない
    for (let i = 0; i < 5; i++) local.save(encode(newGame(1), 8_000 + i));
    expect(JSON.parse(kv.get(BEFORE_RESET_KEY)!).savedAt).toBe(7_000);
  });

  it("is never what loadBest picks, even when it is the newest", async () => {
    const kv = mem();
    const local = new LocalSaveStore(kv);
    const fresh = newGame(1);
    local.save(encode(fresh, 1_000));
    const old = newGame(1);
    old.money = 9;
    local.saveBeforeReset(encode(old, 2_000));
    const r = await loadBest(local, createIndexedDbSnapshots("t10"), NOW);
    expect(r).toMatchObject({ state: { money: 0 }, source: "main" });
  });
});

describe("slotIsAhead (Ruling AC)", () => {
  it("compares progress by earnedAllTime: only a strictly larger kept factory is ahead", () => {
    const a = newGame(1);
    const b = newGame(1);
    a.earnedAllTime = 10;
    b.earnedAllTime = 9;
    expect(slotIsAhead(a, b)).toBe(true);
    expect(slotIsAhead(b, a)).toBe(false);
    b.earnedAllTime = 10;
    expect(slotIsAhead(a, b)).toBe(false);
  });
});

/** 新しい版（このページでは読めない版）のゲームが書いたセーブ。 */
const newerSave = (savedAt = 5) => {
  const env = JSON.parse(encode(newGame(1), savedAt, "new-page"));
  return JSON.stringify({ ...env, v: 99 });
};

describe("saves written by a newer build (step A guard)", () => {
  it.each(["ugf.save.main", "ugf.save.prev", BEFORE_RESET_KEY])(
    "notices a newer-version save in %s",
    (key) => {
      const kv = mem();
      const st = new LocalSaveStore(kv);
      st.save(encode(newGame(1), 1));
      expect(st.hasNewerSave()).toBe(false);
      kv.set(key, newerSave());
      expect(st.hasNewerSave()).toBe(true);
    },
  );

  it("refuses to write main or the before-reset slot over a newer-version main", () => {
    const kv = mem();
    const st = new LocalSaveStore(kv);
    const text = newerSave();
    kv.set("ugf.save.main", text);
    expect(() => st.save(encode(newGame(1), 9))).toThrow();
    expect(() => st.saveBeforeReset(encode(newGame(1), 9))).toThrow();
    expect(kv.get("ugf.save.main")).toBe(text);
    expect(kv.m.has("ugf.save.prev")).toBe(false);
    expect(kv.m.has(BEFORE_RESET_KEY)).toBe(false);
  });

  it.each(["ugf.save.prev", BEFORE_RESET_KEY])(
    "refuses to write anything while %s holds a newer-version save",
    (key) => {
      const kv = mem();
      const st = new LocalSaveStore(kv);
      st.save(encode(newGame(1), 1));
      st.save(encode(newGame(1), 2));
      const text = newerSave();
      kv.set(key, text);
      const before = new Map(kv.m);
      expect(() => st.save(encode(newGame(1), 9))).toThrow();
      expect(() => st.saveBeforeReset(encode(newGame(1), 9))).toThrow();
      expect(kv.m).toEqual(before);
      expect(kv.get(key)).toBe(text);
    },
  );

  it("a snapshot put neither adds nor prunes while a snapshot is from a newer version", async () => {
    const snaps = createIndexedDbSnapshots("t-newer-prune", 3);
    await snaps.put(newerSave(1), 1);
    await snaps.put(encode(newGame(1), 2), 2).catch(() => {});
    await expect(snaps.put(encode(newGame(1), 3), 3)).rejects.toThrow();
    expect((await snaps.list()).map((x) => x.at)).toEqual([1]);
    // 新しい版のスナップショットが無ければ、いつもどおり足して間引く
    const plain = createIndexedDbSnapshots("t-plain-prune", 2);
    for (let i = 1; i <= 3; i++) await plain.put(encode(newGame(1), i), i);
    expect((await plain.list()).map((x) => x.at)).toEqual([3, 2]);
  });

  it("newerSaveExists also looks at the snapshots", async () => {
    const local = new LocalSaveStore(mem());
    const snaps = createIndexedDbSnapshots("t-newer");
    expect(await newerSaveExists(local, snaps)).toBe(false);
    await snaps.put(encode(newGame(1), 3), 3);
    expect(await newerSaveExists(local, snaps)).toBe(false);
    await snaps.put(newerSave(4), 4);
    expect(await newerSaveExists(local, snaps)).toBe(true);
  });

  it("newerSaveExists still answers from localStorage when the snapshots cannot be read", async () => {
    const kv = mem();
    kv.set("ugf.save.main", newerSave());
    const broken = {
      put: async () => {},
      latest: async () => null,
      list: async () => [],
      all: async () => {
        throw new Error("blocked");
      },
    };
    expect(await newerSaveExists(new LocalSaveStore(kv), broken)).toBe(true);
    expect(await newerSaveExists(new LocalSaveStore(mem()), broken)).toBe(false);
  });
});
