import { BALANCE } from "../content/balance";
import type { GameState } from "../core/types";
import { decode, isNewerVersion } from "./serialize";

export interface KeyValue {
  get(k: string): string | null;
  set(k: string, v: string): void;
}

/** localStorage の本体セーブのキー。 */
export const MAIN_SAVE_KEY = "ugf.save.main";
const PREV = "ugf.save.prev";
/**
 * 「はじめから」の直前の工場。スナップショットのように間引かず、次の「はじめから」まで残す。
 * 読み込み（loadBest）には使わない：戻すのは「やり直す前の工場に戻す」だけ。
 */
export const BEFORE_RESET_KEY = "ugf.save.beforeReset";

export interface Valid {
  text: string;
  state: GameState;
  savedAt: number;
}

/** セーブをいつ・どのタブが書いたか（別のタブとの書き合いを見分けるため。古いセーブの tab は null）。 */
export interface SaveStamp {
  savedAt: number;
  tab: string | null;
}

function readValid(kv: KeyValue, key: string): Valid | null {
  try {
    const text = kv.get(key);
    if (text === null) return null;
    const r = decode(text);
    return r.ok ? { text, state: r.state, savedAt: r.savedAt } : null;
  } catch {
    return null;
  }
}

/** 封筒だけを見て、書いた時刻とタブを返す（中身の検証はしない。読めなければ null）。 */
function peek(text: string | null): SaveStamp | null {
  if (text === null) return null;
  try {
    const env: unknown = JSON.parse(text);
    if (typeof env !== "object" || env === null) return null;
    const { savedAt, tab } = env as { savedAt?: unknown; tab?: unknown };
    if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return null;
    return { savedAt, tab: typeof tab === "string" ? tab : null };
  } catch {
    return null;
  }
}

export type SaveSource = "main" | "prev" | "snapshot";

/**
 * 「やり直す前の工場」の slot が、いまの工場より進んでいるか。進み具合は earnedAllTime
 * （これまでに稼いだお金の合計。移転しても減らず、「はじめから」で 0 に戻る）で比べる。
 * 進んでいれば、続けて「はじめから」をしても slot を上書きしない（せっかくの工場を空の工場で消さない）。
 */
export function slotIsAhead(slot: GameState, current: GameState): boolean {
  return slot.earnedAllTime > current.earnedAllTime;
}

export class LocalSaveStore {
  constructor(private kv: KeyValue) {}

  /**
   * 書いてよいものか確かめる（だめなら例外）。読み込めない文字列（壊れた状態から作ったもの）は書かない。
   * 新しい版のページが書いたセーブがどこかにあれば、読めなくても消さない（このページは何も書かない）。
   */
  private assertWritable(text: string): void {
    if (!decode(text).ok) throw new Error("invalid save");
    if (this.hasNewerSave()) throw new Error("newer save");
  }

  /** 本体を書く。書けないとき（assertWritable・容量など）は例外を投げる（呼び出し側が failed として扱う）。 */
  save(text: string): void {
    this.assertWritable(text);
    // 読める main だけを prev に退避する（壊れた main で良い prev を潰さない）
    const cur = readValid(this.kv, MAIN_SAVE_KEY);
    if (cur) {
      try {
        this.kv.set(PREV, cur.text);
      } catch {
        // prev の退避に失敗しても main の保存は試みる
      }
    }
    this.kv.set(MAIN_SAVE_KEY, text);
  }

  load(): GameState | null {
    return readValid(this.kv, MAIN_SAVE_KEY)?.state ?? readValid(this.kv, PREV)?.state ?? null;
  }

  /** 読める本体と一つ前の版（どちらも無ければ空）。 */
  candidates(): Array<Valid & { source: SaveSource }> {
    const out: Array<Valid & { source: SaveSource }> = [];
    const main = readValid(this.kv, MAIN_SAVE_KEY);
    if (main) out.push({ ...main, source: "main" });
    const prev = readValid(this.kv, PREV);
    if (prev) out.push({ ...prev, source: "prev" });
    return out;
  }

  /** 「はじめから」の直前の工場を書く。書けないときは save と同じく例外。 */
  saveBeforeReset(text: string): void {
    this.assertWritable(text);
    this.kv.set(BEFORE_RESET_KEY, text);
  }

  /** 「はじめから」の直前の工場（無い・読めなければ null）。 */
  beforeReset(): Valid | null {
    return readValid(this.kv, BEFORE_RESET_KEY);
  }

  /** 本体・一つ前の版・「はじめから」の前の工場のどれかが、新しい版のページの書いたセーブか。 */
  hasNewerSave(): boolean {
    return [MAIN_SAVE_KEY, PREV, BEFORE_RESET_KEY].some((k) => this.isNewer(k));
  }

  private isNewer(key: string): boolean {
    try {
      return isNewerVersion(this.kv.get(key));
    } catch {
      return false;
    }
  }

  /** 本体を最後に書いたタブと時刻（別のタブとの書き合いを見分けるため）。 */
  peekMain(): SaveStamp | null {
    try {
      return peek(this.kv.get(MAIN_SAVE_KEY));
    } catch {
      return null;
    }
  }
}

export interface SnapshotStore {
  put(text: string, at: number): Promise<void>;
  latest(): Promise<string | null>;
  list(): Promise<Array<{ at: number }>>;
  /** 全スナップショットの本文（新しい順）。 */
  all(): Promise<string[]>;
}

const STORE = "snapshots";

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  });
}

export function createIndexedDbSnapshots(
  dbName = "ugf",
  keep: number = BALANCE.snapshotKeep,
): SnapshotStore {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    dbp ??= new Promise((res, rej) => {
      const r = indexedDB.open(dbName, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "at" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    dbp.catch(() => (dbp = null));
    return dbp;
  };
  return {
    async put(text, at) {
      const db = await open();
      const tx = db.transaction(STORE, "readwrite");
      const os = tx.objectStore(STORE);
      // 新しい版のページが書いたスナップショットがあれば、足しも間引きもしない（消さないため）
      const recs = (await req(os.getAll())) as Array<{ text: string }>;
      if (recs.some((r) => isNewerVersion(r.text))) {
        tx.abort();
        throw new Error("newer save");
      }
      os.put({ at, text });
      const keys = (await req(os.getAllKeys())) as number[];
      keys.sort((a, b) => b - a);
      for (const k of keys.slice(keep)) os.delete(k);
      await txDone(tx);
    },
    async latest() {
      const db = await open();
      const os = db.transaction(STORE, "readonly").objectStore(STORE);
      const keys = (await req(os.getAllKeys())) as number[];
      if (keys.length === 0) return null;
      const rec = await req(os.get(Math.max(...keys)));
      return rec ? (rec.text as string) : null;
    },
    async all() {
      const db = await open();
      const recs = (await req(
        db.transaction(STORE, "readonly").objectStore(STORE).getAll(),
      )) as Array<{ at: number; text: string }>;
      return recs.sort((a, b) => b.at - a.at).map((r) => r.text);
    },
    async list() {
      const db = await open();
      const keys = (await req(
        db.transaction(STORE, "readonly").objectStore(STORE).getAllKeys(),
      )) as number[];
      return keys.sort((a, b) => b - a).map((at) => ({ at }));
    },
  };
}

/**
 * 新しい版のページが書いたセーブ（このページでは読めない版）が、localStorage かスナップショットに
 * あるか。あれば、このページは新しいゲームを始めず、何も書かない（新しい版の進み具合を消さない）。
 */
export async function newerSaveExists(
  local: LocalSaveStore,
  snaps: SnapshotStore,
): Promise<boolean> {
  if (local.hasNewerSave()) return true;
  try {
    return (await snaps.all()).some(isNewerVersion);
  } catch {
    // スナップショットが読めなくても、localStorage の分で決める
    return false;
  }
}

/** これより先の時刻に保存されたものは、時計が進んでいたときのもの（ほかのものより後回し）。 */
export const FUTURE_SAVE_MS = 60_000;

/**
 * 本体・一つ前の版・スナップショットのうち、読めて、いちばん新しく保存されたもの（封筒の savedAt）を使う。
 * 同じ時刻なら本体 → 一つ前 → スナップショットの順。どこから読んだか（source）も返す。
 * now より 1 分を超えて先の時刻のものは、ほかに読めるものがあれば使わない（時計を戻したあと、
 * 進んでいた時計で取ったスナップショットが、そのあとの本体に勝たないように）。進み具合では比べない
 * （進みの少ないセーブをわざと読み込んだのを、元に戻さないため）。
 */
export async function loadBest(
  local: LocalSaveStore,
  snaps: SnapshotStore,
  now: number,
): Promise<{ state: GameState; source: SaveSource } | null> {
  const found: Array<{ state: GameState; savedAt: number; source: SaveSource }> =
    local.candidates();
  try {
    for (const text of await snaps.all()) {
      const r = decode(text);
      if (r.ok) found.push({ state: r.state, savedAt: r.savedAt, source: "snapshot" });
    }
  } catch {
    // スナップショットが読めなくても、localStorage の分で続ける
  }
  const future = (f: (typeof found)[number]) => f.savedAt > now + FUTURE_SAVE_MS;
  let best: (typeof found)[number] | null = null;
  for (const f of found) {
    if (!best) best = f;
    else if (future(f) !== future(best)) {
      if (future(best)) best = f;
    } else if (f.savedAt > best.savedAt) best = f;
  }
  return best ? { state: best.state, source: best.source } : null;
}
