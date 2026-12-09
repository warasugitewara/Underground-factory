import type { GameState } from "../core/types";
import { BALANCE } from "../content/balance";
import { decode, encode } from "./serialize";
import type { LocalSaveStore, SnapshotStore } from "./storage";

export type SaveStatus =
  | { kind: "ok"; at: number }
  | { kind: "failed"; at: number }
  | { kind: "otherTab" };

export interface Autosaver {
  saveNow(): void;
  /** すぐにスナップショットを1つ取る（読み込み直後・読み込みや移転の前）。別のタブに譲ったあとは何もしない。 */
  snapshotNow(): void;
  /** 本体のセーブが外で書き換わったかもしれないとき（storage イベント）に呼ぶ。 */
  checkExternalWrite(): void;
  tick(): void;
  stop(): void;
}

/**
 * 自動セーブ。本体には自分のタブの id を書き、書く前に「読み込み（または自分が最後に書いた）あとに
 * 別のタブが本体を書いていないか」を確かめる。書いていたら上書きせず otherTab にする
 * （BroadcastChannel が届かなくても気づけるように）。
 */
export function createAutosaver(o: {
  getState: () => GameState;
  local: LocalSaveStore;
  snaps: SnapshotStore;
  now: () => number;
  onStatus: (st: SaveStatus) => void;
  tabId: string;
  /**
   * 読み込んだときの本体（peekMain）。読み込みと自動セーブの開始のあいだに待ちがあるなら渡す。
   * 省くと、作った時点の本体を読み込んだものとみなす。
   */
  knownMain?: { savedAt: number; tab: string | null } | null;
  channel?: {
    postMessage(m: unknown): void;
    onmessage: ((e: { data: any }) => void) | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
}): Autosaver {
  const start = o.now();
  let lastSaveAt = start;
  let lastSnapAt = start;
  let lastSavedAt = start;
  let blocked = false;
  // 読み込んだ時点の本体（これより後に別のタブが書いたら譲る）
  let knownMain = o.knownMain !== undefined ? o.knownMain : o.local.peekMain();

  const block = () => {
    if (blocked) return;
    blocked = true;
    o.onStatus({ kind: "otherTab" });
  };

  /** 本体が、自分の知らないうちに別のタブ（か古い版）に書かれたか。 */
  const foreignWrite = (): boolean => {
    const cur = o.local.peekMain();
    if (!cur) return false;
    if (knownMain && cur.savedAt === knownMain.savedAt && cur.tab === knownMain.tab) return false;
    return cur.tab !== o.tabId || !knownMain;
  };

  if (o.channel) {
    o.channel.onmessage = (e) => {
      const d = e?.data;
      if (!d || d.type !== "saved" || typeof d.tabId !== "string" || typeof d.savedAt !== "number")
        return;
      if (d.tabId === o.tabId || d.savedAt <= lastSavedAt || blocked) return;
      block();
    };
  }

  function saveNow(): void {
    if (blocked) return;
    if (foreignWrite()) {
      block();
      return;
    }
    const at = o.now();
    lastSaveAt = at;
    try {
      // 読み込めない文字列なら store が書かずに例外を投げる → failed
      o.local.save(encode(o.getState(), at, o.tabId));
    } catch {
      o.onStatus({ kind: "failed", at });
      return;
    }
    lastSavedAt = at;
    knownMain = { savedAt: at, tab: o.tabId };
    o.onStatus({ kind: "ok", at });
    try {
      o.channel?.postMessage({ type: "saved", tabId: o.tabId, savedAt: at });
    } catch {
      // 通知失敗は保存の成否に影響しない
    }
  }

  function snapshotNow(): void {
    if (blocked) return;
    // 別のタブが本体を書いていたら、こちらの古い状態を新しいスナップショットとして残さない
    if (foreignWrite()) {
      block();
      return;
    }
    const at = o.now();
    lastSnapAt = at;
    try {
      const text = encode(o.getState(), at, o.tabId);
      if (!decode(text).ok) return;
      void o.snaps.put(text, at).catch(() => {});
    } catch {
      // スナップショットは補助。失敗してもゲームは続ける
    }
  }

  return {
    saveNow,
    snapshotNow,
    checkExternalWrite() {
      if (!blocked && foreignWrite()) block();
    },
    tick() {
      if (blocked) return;
      const t = o.now();
      if (t - lastSaveAt >= BALANCE.autosaveMs) saveNow();
      if (blocked) return;
      if (t - lastSnapAt >= BALANCE.snapshotMs) snapshotNow();
    },
    stop() {
      if (o.channel) o.channel.onmessage = null;
    },
  };
}
