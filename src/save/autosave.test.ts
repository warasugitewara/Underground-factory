import { describe, it, expect, vi } from "vite-plus/test";
import { createAutosaver, type SaveStatus } from "./autosave";
import { LocalSaveStore, type KeyValue, type SnapshotStore } from "./storage";
import { newGame } from "../core/state";
import { BALANCE } from "../content/balance";

function setup(kvOverride?: Partial<KeyValue>) {
  const m = new Map<string, string>();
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
    getState: () => newGame(t),
    local: new LocalSaveStore(kv),
    snaps,
    now: () => t,
    onStatus: (s) => statuses.push(s),
    tabId: "me",
    channel,
  });
  return { a, m, put, channel, statuses, advance: (ms: number) => (t += ms) };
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

  it("stop() detaches the channel", () => {
    const x = setup();
    x.a.stop();
    expect(x.channel.onmessage).toBeNull();
  });
});
