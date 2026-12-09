import type { GameState } from "../core/types";
import { BALANCE } from "../content/balance";
import { encode } from "./serialize";
import type { LocalSaveStore, SnapshotStore } from "./storage";

export type SaveStatus =
  | { kind: "ok"; at: number }
  | { kind: "failed"; at: number }
  | { kind: "otherTab" };

export function createAutosaver(o: {
  getState: () => GameState;
  local: LocalSaveStore;
  snaps: SnapshotStore;
  now: () => number;
  onStatus: (st: SaveStatus) => void;
  tabId: string;
  channel?: {
    postMessage(m: unknown): void;
    onmessage: ((e: { data: any }) => void) | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
}): { saveNow(): void; tick(): void; stop(): void } {
  const start = o.now();
  let lastSaveAt = start;
  let lastSnapAt = start;
  let lastSavedAt = start;
  let blocked = false;

  if (o.channel) {
    o.channel.onmessage = (e) => {
      const d = e?.data;
      if (!d || d.type !== "saved" || typeof d.tabId !== "string" || typeof d.savedAt !== "number")
        return;
      if (d.tabId === o.tabId || d.savedAt <= lastSavedAt || blocked) return;
      blocked = true;
      o.onStatus({ kind: "otherTab" });
    };
  }

  function saveNow(): void {
    if (blocked) return;
    const at = o.now();
    lastSaveAt = at;
    try {
      o.local.save(encode(o.getState(), at));
    } catch {
      o.onStatus({ kind: "failed", at });
      return;
    }
    lastSavedAt = at;
    o.onStatus({ kind: "ok", at });
    try {
      o.channel?.postMessage({ type: "saved", tabId: o.tabId, savedAt: at });
    } catch {
      // 通知失敗は保存の成否に影響しない
    }
  }

  function snapshot(): void {
    const at = o.now();
    lastSnapAt = at;
    try {
      void o.snaps.put(encode(o.getState(), at), at).catch(() => {});
    } catch {
      // スナップショットは補助。失敗してもゲームは続ける
    }
  }

  return {
    saveNow,
    tick() {
      if (blocked) return;
      const t = o.now();
      if (t - lastSaveAt >= BALANCE.autosaveMs) saveNow();
      if (blocked) return;
      if (t - lastSnapAt >= BALANCE.snapshotMs) snapshot();
    },
    stop() {
      if (o.channel) o.channel.onmessage = null;
    },
  };
}
