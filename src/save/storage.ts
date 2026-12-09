import type { GameState } from "../core/types";
import { decode } from "./serialize";

export interface KeyValue {
  get(k: string): string | null;
  set(k: string, v: string): void;
}

/** localStorage の本体セーブのキー。 */
export const MAIN_SAVE_KEY = "ugf.save.main";
const PREV = "ugf.save.prev";

function readValid(kv: KeyValue, key: string): { text: string; state: GameState } | null {
  try {
    const text = kv.get(key);
    if (text === null) return null;
    const r = decode(text);
    return r.ok ? { text, state: r.state } : null;
  } catch {
    return null;
  }
}

export class LocalSaveStore {
  constructor(private kv: KeyValue) {}

  /** 書き込み失敗時は例外を投げる（呼び出し側が failed として扱う）。 */
  save(text: string): void {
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

export function createIndexedDbSnapshots(dbName = "ugf", keep = 10): SnapshotStore {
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

/** localStorage（main→prev）を優先し、駄目なら IndexedDB の最新スナップショット。 */
export async function loadBest(
  local: LocalSaveStore,
  snaps: SnapshotStore,
): Promise<GameState | null> {
  const l = local.load();
  if (l) return l;
  try {
    for (const text of await snaps.all()) {
      const r = decode(text);
      if (r.ok) return r.state;
    }
  } catch {
    // 読めなければ新規扱い
  }
  return null;
}
