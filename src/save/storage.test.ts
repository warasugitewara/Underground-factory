import "fake-indexeddb/auto";
import { describe, it, expect } from "vite-plus/test";
import { LocalSaveStore, createIndexedDbSnapshots, loadBest, type KeyValue } from "./storage";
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

describe("IndexedDB snapshots", () => {
  it("stores, lists newest first, returns latest and prunes to keep", async () => {
    const snaps = createIndexedDbSnapshots("t1", 3);
    expect(await snaps.latest()).toBeNull();
    for (let i = 1; i <= 5; i++) await snaps.put(`s${i}`, i * 10);
    expect((await snaps.list()).map((x) => x.at)).toEqual([50, 40, 30]);
    expect(await snaps.latest()).toBe("s5");
  });

  it("loadBest uses the newest valid save of main, prev and snapshots, and says which", async () => {
    const snaps = createIndexedDbSnapshots("t2");
    const local = new LocalSaveStore(mem());
    expect(await loadBest(local, snaps)).toBeNull();
    const g = newGame(1);
    g.money = 99;
    await snaps.put(encode(g, 1), 1);
    expect(await loadBest(local, snaps)).toMatchObject({
      state: { money: 99 },
      source: "snapshot",
    });
    const l = newGame(1);
    l.money = 5;
    local.save(encode(l, 2));
    expect(await loadBest(local, snaps)).toMatchObject({ state: { money: 5 }, source: "main" });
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
    expect(await loadBest(local, snaps)).toMatchObject({ state: { money: 2 }, source: "snapshot" });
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
    expect(await loadBest(local, none)).toMatchObject({ state: { money: 2 }, source: "prev" });
    kv.set("ugf.save.main", encode(a, 9_000));
    expect(await loadBest(local, none)).toMatchObject({ state: { money: 1 }, source: "main" });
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
    expect(await loadBest(new LocalSaveStore(mem()), bad)).toBeNull();
  });

  it("loadBest skips a corrupt newest snapshot and uses an older valid one", async () => {
    const snaps = createIndexedDbSnapshots("t3");
    const g = newGame(1);
    g.money = 42;
    await snaps.put(encode(g, 1), 1);
    await snaps.put("corrupt", 2);
    expect((await loadBest(new LocalSaveStore(mem()), snaps))?.state.money).toBe(42);
  });

  it("loadBest falls to a snapshot when main and prev are both corrupt", async () => {
    const kv = mem();
    kv.set("ugf.save.main", "x");
    kv.set("ugf.save.prev", "y");
    const snaps = createIndexedDbSnapshots("t4");
    const g = newGame(1);
    g.money = 8;
    await snaps.put(encode(g, 1), 1);
    expect((await loadBest(new LocalSaveStore(kv), snaps))?.state.money).toBe(8);
  });
});
