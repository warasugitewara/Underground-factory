import type { GameState } from "../core/types";
import { BALANCE } from "../content/balance";
import { decode, encode } from "./serialize";
import { slotIsAhead, type LocalSaveStore, type SnapshotStore } from "./storage";

export type SaveStatus =
  | { kind: "ok"; at: number }
  | { kind: "failed"; at: number }
  /** 別のタブ（newer なら新しい版のページ）が本体を書いた。このタブはもう書かない。 */
  | { kind: "otherTab"; newer?: true };

export interface Autosaver {
  saveNow(): void;
  /**
   * すぐにスナップショットを1つ取る（読み込み直後・読み込みや移転の前）。
   * 別のタブに譲った（いま譲った）ときは何もせず false。
   */
  snapshotNow(): boolean;
  /**
   * 「はじめから」の前に、いまの工場を間引かれない場所（BEFORE_RESET_KEY）に書く。
   * 別のタブに譲ったときは otherTab、書けなかったら failed（どちらも、はじめからやり直してはいけない）。
   * 取ってある工場のほうが進んでいれば（slotIsAhead）上書きせず keptEarlier（やり直してよい）。
   */
  keepBeforeReset(): "ok" | "keptEarlier" | "otherTab" | "failed";
  /** 「はじめから」の直前の工場（無ければ null）。 */
  beforeReset(): { state: GameState; savedAt: number } | null;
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

  const block = (newer = false) => {
    if (blocked) return;
    blocked = true;
    o.onStatus(newer ? { kind: "otherTab", newer: true } : { kind: "otherTab" });
  };

  /**
   * 本体が、自分の知らないうちに別のタブ（か古い版）に書かれたか。新しい版のページが書いたセーブ
   * （このページでは読めない版）が本体・一つ前・「はじめから」の前のどれかにあれば、だれが書いたかに
   * よらず書かれたものとして、ここで譲る。
   */
  const foreignWrite = (): boolean => {
    if (o.local.hasNewerSave()) {
      block(true);
      return true;
    }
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
      // 新しい版のページが書いたなら、そう伝える（「別のタブ」ではなく再読み込みをお願いする）
      block(o.local.hasNewerSave());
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

  function snapshotNow(): boolean {
    if (blocked) return false;
    // 別のタブが本体を書いていたら、こちらの古い状態を新しいスナップショットとして残さない
    if (foreignWrite()) {
      block();
      return false;
    }
    const at = o.now();
    lastSnapAt = at;
    try {
      const text = encode(o.getState(), at, o.tabId);
      if (!decode(text).ok) return true;
      void o.snaps.put(text, at).catch(() => {});
    } catch {
      // スナップショットは補助。失敗してもゲームは続ける
    }
    return true;
  }

  function keepBeforeReset(): "ok" | "keptEarlier" | "otherTab" | "failed" {
    if (blocked) return "otherTab";
    if (foreignWrite()) {
      block();
      return "otherTab";
    }
    const earlier = o.local.beforeReset();
    if (earlier && slotIsAhead(earlier.state, o.getState())) return "keptEarlier";
    try {
      o.local.saveBeforeReset(encode(o.getState(), o.now(), o.tabId));
      return "ok";
    } catch {
      return "failed";
    }
  }

  return {
    saveNow,
    snapshotNow,
    keepBeforeReset,
    beforeReset() {
      const v = o.local.beforeReset();
      return v ? { state: v.state, savedAt: v.savedAt } : null;
    },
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
