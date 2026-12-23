import { describe, it, expect, vi } from "vite-plus/test";
import { createAutosaver, type SaveStatus } from "./autosave";
import { LocalSaveStore, type KeyValue, type SnapshotStore } from "./storage";
import { newGame } from "../core/state";
import { encode } from "./serialize";
import { BALANCE } from "../content/balance";

function setup(
  kvOverride?: Partial<KeyValue>,
  before?: (m: Map<string, string>) => void,
  knownMain?: { savedAt: number; tab: string | null } | null,
  shape?: (s: ReturnType<typeof newGame>) => void,
) {
  const m = new Map<string, string>();
  before?.(m);
  const kv: KeyValue = {
    get: (k) => m.get(k) ?? null,
    set: (k, v) => void m.set(k, v),
    ...kvOverride,
  };
  const put = vi.fn(async (_text: string, _at: number) => {});
  const snaps: SnapshotStore = {
    put,
    latest: async () => null,
    all: async () => [],
    list: async () => [],
  };
  const channel = {
    postMessage: vi.fn(),
    onmessage: null as ((e: { data: any }) => void) | null,
  };
  let t = 1_000;
  const statuses: SaveStatus[] = [];
  const a = createAutosaver({
    getState: () => {
      const s = newGame(t);
      shape?.(s);
      return s;
    },
    local: new LocalSaveStore(kv),
    snaps,
    now: () => t,
    onStatus: (s) => statuses.push(s),
    tabId: "me",
    channel,
    ...(knownMain !== undefined ? { knownMain } : {}),
  });
  return { a, m, put, channel, statuses, advance: (ms: number) => (t += ms), now: () => t };
}

describe("autosaver", () => {
  it("saves every autosaveMs and broadcasts", () => {
    const x = setup();
    x.advance(BALANCE.autosaveMs - 1);
    x.a.tick();
    expect(x.m.has("ugf.save.main")).toBe(false);
    x.advance(1);
    x.a.tick();
    expect(x.m.has("ugf.save.main")).toBe(true);
    expect(x.channel.postMessage).toHaveBeenCalledWith({
      type: "saved",
      tabId: "me",
      savedAt: 1_000 + BALANCE.autosaveMs,
    });
    expect(x.statuses.at(-1)).toEqual({ kind: "ok", at: 1_000 + BALANCE.autosaveMs });
  });

  it("takes a snapshot every snapshotMs", () => {
    const x = setup();
    x.advance(BALANCE.snapshotMs - 1);
    x.a.tick();
    expect(x.put).not.toHaveBeenCalled();
    x.advance(1);
    x.a.tick();
    expect(x.put).toHaveBeenCalledTimes(1);
  });

  it("reports failure when localStorage throws, without throwing", () => {
    const x = setup({
      set: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    });
    expect(() => x.a.saveNow()).not.toThrow();
    expect(x.statuses.at(-1)).toEqual({ kind: "failed", at: 1_000 });
    expect(x.channel.postMessage).not.toHaveBeenCalled();
  });

  it("does not throw when snapshot put rejects", async () => {
    const x = setup();
    x.put.mockRejectedValue(new Error("idb"));
    x.advance(BALANCE.snapshotMs);
    expect(() => x.a.tick()).not.toThrow();
    await Promise.resolve();
  });

  it("stops autosave when another tab saved newer data", () => {
    const x = setup();
    x.advance(BALANCE.autosaveMs);
    x.a.saveNow();
    x.channel.onmessage?.({
      data: { type: "saved", tabId: "other", savedAt: 1_000 + BALANCE.autosaveMs + 5 },
    });
    expect(x.statuses.at(-1)).toEqual({ kind: "otherTab" });
    const before = x.m.get("ugf.save.main");
    x.advance(BALANCE.autosaveMs * 2);
    x.a.tick();
    x.a.saveNow();
    expect(x.m.get("ugf.save.main")).toBe(before);
  });

  it("ignores own, older and malformed messages", () => {
    const x = setup();
    x.advance(BALANCE.autosaveMs);
    x.a.saveNow();
    const n = x.statuses.length;
    x.channel.onmessage?.({ data: { type: "saved", tabId: "me", savedAt: 9e12 } });
    x.channel.onmessage?.({ data: { type: "saved", tabId: "other", savedAt: 1 } });
    x.channel.onmessage?.({ data: null });
    x.channel.onmessage?.({ data: { type: "saved", tabId: "other", savedAt: "x" } });
    expect(x.statuses.length).toBe(n);
  });

  it("writes its tab id into the save", () => {
    const x = setup();
    x.a.saveNow();
    expect(JSON.parse(x.m.get("ugf.save.main")!).tab).toBe("me");
  });

  it("snapshotNow takes a snapshot at once and restarts the snapshot timer", () => {
    const x = setup();
    x.advance(5);
    x.a.snapshotNow();
    expect(x.put).toHaveBeenCalledTimes(1);
    expect(x.put.mock.calls[0]![1]).toBe(1_005);
    x.advance(BALANCE.snapshotMs - 1);
    x.a.tick();
    expect(x.put).toHaveBeenCalledTimes(1);
    x.advance(1);
    x.a.tick();
    expect(x.put).toHaveBeenCalledTimes(2);
  });

  it("a blocked tab takes no snapshots (its old state must not look newest)", () => {
    const x = setup();
    x.channel.onmessage?.({ data: { type: "saved", tabId: "other", savedAt: 9e12 } });
    x.a.snapshotNow();
    expect(x.put).not.toHaveBeenCalled();
  });

  it("does not overwrite main written by another tab since its load (no broadcast needed)", () => {
    const x = setup();
    x.a.saveNow();
    expect(x.statuses.at(-1)?.kind).toBe("ok");
    // 別のタブが書いた（BroadcastChannel は届かなかった）
    const theirs = encode(newGame(1), 2_000, "other");
    x.m.set("ugf.save.main", theirs);
    x.advance(BALANCE.autosaveMs);
    x.a.tick();
    expect(x.statuses.at(-1)).toEqual({ kind: "otherTab" });
    expect(x.m.get("ugf.save.main")).toBe(theirs);
    x.a.saveNow();
    expect(x.m.get("ugf.save.main")).toBe(theirs);
  });

  it("a main present at start (this tab's load) does not block; a later foreign write does", () => {
    const loaded = encode(newGame(1), 500, "earlier-tab");
    const x = setup(undefined, (m) => m.set("ugf.save.main", loaded));
    x.a.saveNow();
    expect(x.statuses.at(-1)?.kind).toBe("ok");
    expect(JSON.parse(x.m.get("ugf.save.main")!).tab).toBe("me");
  });

  it("uses the main peeked at load time: a write while the scene was being set up blocks (r2)", () => {
    // 読み込んだときの本体
    const atLoad = { savedAt: 500, tab: "earlier-tab" };
    // 画面の準備をしているあいだに、別のタブが本体を書いた
    const theirs = encode(newGame(1), 900, "other");
    const x = setup(undefined, (m) => m.set("ugf.save.main", theirs), atLoad);
    x.a.saveNow();
    expect(x.statuses.at(-1)).toEqual({ kind: "otherTab" });
    expect(x.m.get("ugf.save.main")).toBe(theirs);
  });

  it("snapshotNow does not snapshot (and yields) when another tab wrote main since the load", () => {
    const theirs = encode(newGame(1), 900, "other");
    const x = setup(undefined, (m) => m.set("ugf.save.main", theirs), { savedAt: 500, tab: "a" });
    x.a.snapshotNow();
    expect(x.put).not.toHaveBeenCalled();
    expect(x.statuses.at(-1)).toEqual({ kind: "otherTab" });
  });

  it("knownMain null (nothing at load) blocks if a main appeared before the saver started", () => {
    const theirs = encode(newGame(1), 900, "other");
    const x = setup(undefined, (m) => m.set("ugf.save.main", theirs), null);
    x.a.saveNow();
    expect(x.statuses.at(-1)).toEqual({ kind: "otherTab" });
  });

  it("an old-format main (no tab id) written after this tab's load also blocks", () => {
    const x = setup();
    x.a.saveNow();
    x.m.set("ugf.save.main", encode(newGame(1), 3_000));
    x.a.saveNow();
    expect(x.statuses.at(-1)).toEqual({ kind: "otherTab" });
  });

  it("checkExternalWrite (the storage event) blocks at once on a foreign write and ignores its own", () => {
    const x = setup();
    x.a.saveNow();
    x.a.checkExternalWrite();
    expect(x.statuses.at(-1)?.kind).toBe("ok");
    x.m.set("ugf.save.main", encode(newGame(1), 2_000, "other"));
    x.a.checkExternalWrite();
    expect(x.statuses.at(-1)).toEqual({ kind: "otherTab" });
  });

  it("reports failed and keeps main when the state does not encode to a valid save", () => {
    let bad = false;
    const m = new Map<string, string>();
    const kv: KeyValue = { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v) };
    const statuses: SaveStatus[] = [];
    const a = createAutosaver({
      getState: () => {
        const g = newGame(1);
        if (bad) g.money = NaN; // JSON では null になり、読み込めない
        return g;
      },
      local: new LocalSaveStore(kv),
      snaps: {
        put: async () => {},
        latest: async () => null,
        all: async () => [],
        list: async () => [],
      },
      now: () => 10,
      onStatus: (st) => statuses.push(st),
      tabId: "me",
    });
    a.saveNow();
    const good = m.get("ugf.save.main");
    bad = true;
    a.saveNow();
    expect(statuses.at(-1)).toEqual({ kind: "failed", at: 10 });
    expect(m.get("ugf.save.main")).toBe(good);
  });

  it("keepBeforeReset writes the current state to the before-reset slot", () => {
    const x = setup();
    expect(x.a.beforeReset()).toBeNull();
    expect(x.a.keepBeforeReset()).toBe("ok");
    const text = x.m.get("ugf.save.beforeReset")!;
    expect(JSON.parse(text).tab).toBe("me");
    expect(x.a.beforeReset()?.state.now).toBe(x.now());
    // スナップショットとは別：put は呼ばれない
    expect(x.put).not.toHaveBeenCalled();
  });

  it("keepBeforeReset does not overwrite a kept factory that is further along (Ruling AC)", () => {
    const x = setup();
    const ahead = newGame(1);
    ahead.earnedAllTime = 1e6;
    ahead.depth = 300;
    const text = encode(ahead, 500);
    x.m.set("ugf.save.beforeReset", text);
    // いまの工場（新しいゲーム、earnedAllTime 0）では上書きしない
    expect(x.a.keepBeforeReset()).toBe("keptEarlier");
    expect(x.m.get("ugf.save.beforeReset")).toBe(text);
    expect(x.a.beforeReset()?.state.depth).toBe(300);
  });

  it("keepBeforeReset overwrites a kept factory that is behind or level with the current one", () => {
    const cases: Array<[kept: number, current: number]> = [
      [100, 5_000], // いまのほうが進んでいる
      [0, 0], // 同じ（新しいゲーム同士）：新しいほうで上書き
    ];
    for (const [kept, current] of cases) {
      const old = newGame(1);
      old.earnedAllTime = kept;
      old.depth = 5;
      const x = setup(
        undefined,
        (m) => m.set("ugf.save.beforeReset", encode(old, 500)),
        undefined,
        (s) => {
          s.earnedAllTime = current;
          s.depth = 42;
        },
      );
      expect(x.a.keepBeforeReset()).toBe("ok");
      expect(x.a.beforeReset()?.state.depth).toBe(42);
    }
  });

  it("keepBeforeReset refuses (otherTab) when another tab wrote main, and writes nothing", () => {
    const theirs = encode(newGame(1), 900, "other");
    const x = setup(undefined, (m) => m.set("ugf.save.main", theirs), { savedAt: 500, tab: "a" });
    expect(x.a.keepBeforeReset()).toBe("otherTab");
    expect(x.m.has("ugf.save.beforeReset")).toBe(false);
    expect(x.statuses.at(-1)).toEqual({ kind: "otherTab" });
    expect(x.a.keepBeforeReset()).toBe("otherTab");
  });

  it("keepBeforeReset reports failed when localStorage throws", () => {
    const x = setup({
      set: () => {
        throw new Error("quota");
      },
    });
    expect(x.a.keepBeforeReset()).toBe("failed");
  });

  it("snapshotNow says whether it ran (false once the tab gave way)", () => {
    const x = setup();
    expect(x.a.snapshotNow()).toBe(true);
    x.m.set("ugf.save.main", encode(newGame(1), 2_000, "other"));
    expect(x.a.snapshotNow()).toBe(false);
    expect(x.a.snapshotNow()).toBe(false);
  });

  it("stop() detaches the channel", () => {
    const x = setup();
    x.a.stop();
    expect(x.channel.onmessage).toBeNull();
  });
});

describe("autosaver and a save from a newer build (step A guard)", () => {
  const newer = (savedAt: number, tab = "new-page") =>
    JSON.stringify({ ...JSON.parse(encode(newGame(1), savedAt, tab)), v: 99 });

  it("a newer-version main appearing later (storage event) stops all writing", () => {
    const { a, m, put, statuses, advance } = setup();
    a.saveNow();
    expect(statuses.at(-1)).toMatchObject({ kind: "ok" });
    const text = newer(5_000);
    m.set("ugf.save.main", text);
    const prev = m.get("ugf.save.prev");
    a.checkExternalWrite();
    expect(statuses.at(-1)).toEqual({ kind: "otherTab", newer: true });
    put.mockClear();
    a.saveNow();
    expect(a.snapshotNow()).toBe(false);
    expect(a.keepBeforeReset()).toBe("otherTab");
    advance(BALANCE.snapshotMs + BALANCE.autosaveMs);
    a.tick();
    expect(m.get("ugf.save.main")).toBe(text);
    expect(m.get("ugf.save.prev")).toBe(prev);
    expect(m.has("ugf.save.beforeReset")).toBe(false);
    expect(put).not.toHaveBeenCalled();
  });

  it("even if the newer page wrote with this tab's id, saving does not overwrite it", () => {
    const { a, m, statuses } = setup();
    a.saveNow();
    const text = newer(1_000, "me");
    m.set("ugf.save.main", text);
    a.saveNow();
    expect(m.get("ugf.save.main")).toBe(text);
    expect(statuses.at(-1)).toEqual({ kind: "otherTab", newer: true });
  });

  it("a 'saved' message from a newer page shows the newer-version message", () => {
    const { a, m, channel, statuses } = setup();
    a.saveNow();
    m.set("ugf.save.main", newer(5_000));
    channel.onmessage!({ data: { type: "saved", tabId: "new-page", savedAt: 5_000 } });
    expect(statuses.at(-1)).toEqual({ kind: "otherTab", newer: true });
  });

  it("a newer-version prev or before-reset slot also stops this tab's writing, with that message", () => {
    for (const key of ["ugf.save.prev", "ugf.save.beforeReset"]) {
      const { a, m, put, statuses } = setup();
      a.saveNow();
      const text = newer(5_000);
      m.set(key, text);
      const main = m.get("ugf.save.main");
      put.mockClear();
      a.saveNow();
      expect(a.snapshotNow()).toBe(false);
      expect(statuses.at(-1)).toEqual({ kind: "otherTab", newer: true });
      expect(m.get("ugf.save.main")).toBe(main);
      expect(m.get(key)).toBe(text);
      expect(put).not.toHaveBeenCalled();
    }
  });

  it.each(["saveNow", "snapshotNow", "keepBeforeReset", "checkExternalWrite"] as const)(
    "%s gives way before writing anything, says why once (newer first), and stays quiet after",
    (write) => {
      for (const newerPrev of [false, true]) {
        const { a, m, put, statuses } = setup();
        a.saveNow();
        m.set("ugf.save.main", encode(newGame(1), 9_999, "other"));
        if (newerPrev) m.set("ugf.save.prev", newer(5_000));
        const before = new Map(m);
        const told = statuses.length;
        a[write]();
        a[write]();
        expect(statuses.slice(told)).toEqual([
          newerPrev ? { kind: "otherTab", newer: true } : { kind: "otherTab" },
        ]);
        expect(m).toEqual(before);
        expect(put).not.toHaveBeenCalled();
      }
    },
  );

  it("another tab of the same version is still just 「別のタブ」", () => {
    const { a, m, statuses } = setup();
    a.saveNow();
    m.set("ugf.save.main", encode(newGame(1), 9_999, "other"));
    a.checkExternalWrite();
    expect(statuses.at(-1)).toEqual({ kind: "otherTab" });
  });
});
