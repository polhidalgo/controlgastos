import type { Change, Result } from "./sync-protocol";

export type RecordState = {
  key: string;
  op: Change;
  // Freeze the attempted write. Later keystrokes change op, not the payload
  // that might already have committed on the server.
  attempt?: Change;
  issue?: Exclude<Result, { status: "accepted" }>;
  acceptedAt?: number;
  updatedAt: number;
};
type Records = Map<string, RecordState>;
type Transform = (rows: Records) => void;

function open(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("ops", { keyPath: "key" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("IndexedDB is blocked"));
  });
}

let connection: Promise<IDBDatabase> | undefined;
let memory: Records | undefined;
let latest: Records = new Map();
let chain = Promise.resolve();

export const volatileStorage = () => memory !== undefined;

// An atomic read/modify/write protects acknowledgements from interleaving with
// user edits, including in another tab. No success before transaction commit.
async function transact(change: Transform) {
  const db = await (connection ??= open("sc-offline-v2"));
  return new Promise<Records>((resolve, reject) => {
    const tx = db.transaction("ops", "readwrite");
    const store = tx.objectStore("ops");
    const read = store.getAll();
    let after: Records;
    read.onsuccess = () => {
      const before: Records = new Map(read.result.map((r: RecordState) => [r.key, r]));
      latest = before;
      after = new Map(before);
      change(after);
      for (const [key, row] of after) if (before.get(key) !== row) store.put(row);
      for (const key of before.keys()) if (!after.has(key)) store.delete(key);
    };
    tx.oncomplete = () => resolve(after);
    tx.onabort = () => reject(tx.error);
  });
}

// On a failed write, retain the complete latest view for this tab. Never mix
// successful IDB reads with invisible memory-only writes. Surface this in the UI.
export function records(change: Transform = () => {}) {
  const job = chain.then(async () => {
    if (!memory) {
      try {
        latest = await transact(change);
        return [...latest.values()];
      } catch {
        memory = new Map(latest);
      }
    }
    change(memory);
    return [...memory.values()];
  });
  chain = job.then(
    () => {},
    () => {},
  );
  return job;
}

export type Legacy = { key: string; seq: number; op: Record<string, unknown> };

// Keep v1 isolated. Its unscoped changes lack both program and original value.
// Also surface known invalid notes marked "synced" by the previous version.
export async function legacyChanges(): Promise<Legacy[]> {
  const db = await open("sc-offline");
  try {
    return await new Promise<Legacy[]>((resolve, reject) => {
      const req = db.transaction("ops").objectStore("ops").getAll();
      req.onerror = () => reject(req.error);
      req.onsuccess = () =>
        resolve(
          req.result.filter((r) => !r.synced || r.op?.note?.length > 2000 || r.op?.notes?.length > 2000 || r.op?.set?.setNumber > 20),
        );
    });
  } finally {
    db.close();
  }
}

export async function removeLegacy(items: Legacy[]) {
  const db = await open("sc-offline");
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("ops", "readwrite");
      const store = tx.objectStore("ops");
      for (const { key, seq } of items) {
        const req = store.get(key);
        req.onsuccess = () => {
          if (req.result?.seq === seq) store.delete(key);
        };
      }
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
