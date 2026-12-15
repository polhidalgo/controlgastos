// Offline-first writes for the session logger. Every change is stored on the phone (IndexedDB) first, then
// posted to /api/sync in order; nothing is lost when the gym has no signal. Records are keyed by what they
// change (one per set, note, meta…), so only the latest value of each is kept and re-sending is harmless.
// Synced records stay ~1.5 days as a journal, re-applied when the page loads from a stale offline copy.

import type { Readiness } from "./program-model";

type StrengthDay = string;

export type SetPayload = {
  exerciseKey: string;
  exerciseName: string;
  setNumber: number;
  weightKg: number | null;
  reps: string | null;
  rpe: number | null;
  done: boolean;
};
export type MetaPatch = { readiness?: Readiness; cmjCm?: number | null; bodyweight?: number | null };

export type Op =
  | { type: "start"; sessionId: string; week: number; day: StrengthDay; date: string; startedAt: string; readiness: Readiness; cmjCm: number | null; bodyweight: number | null }
  | { type: "meta"; sessionId: string; patch: MetaPatch }
  | { type: "set"; sessionId: string; set: SetPayload }
  | { type: "note"; sessionId: string; exerciseKey: string; note: string }
  /** ⇄ Swap: the exercise really done in a planned slot (null = back to the plan). */
  | { type: "swap"; sessionId: string; exerciseKey: string; exerciseName: string | null }
  | { type: "finish"; sessionId: string; sessionRpe: number | null; durationMin: number | null; notes: string | null; completedAt: string };

export type OpRecord = { key: string; sessionId: string; op: Op; seq: number; synced: boolean; ts: number };

export type SyncState = {
  /** Changes stored on the phone that the server doesn't have yet. */
  pending: number;
  syncing: boolean;
  /** Last attempt failed (no signal, server down). */
  offline: boolean;
  /** The server answered with the login page: the passcode cookie is gone. */
  needsLogin: boolean;
  /** Changes the server refused (bad data) and that were dropped. */
  failed: number;
};

const JOURNAL_MS = 36 * 3600 * 1000;

export function opKey(op: Op): string {
  switch (op.type) {
    case "set":
      return `${op.sessionId}|set|${op.set.exerciseKey}|${op.set.setNumber}`;
    case "note":
      return `${op.sessionId}|note|${op.exerciseKey}`;
    case "swap":
      return `${op.sessionId}|swap|${op.exerciseKey}`;
    default:
      return `${op.sessionId}|${op.type}`;
  }
}

// ─── Storage (IndexedDB, in-memory fallback) ─────────────────────────────────

const memory = new Map<string, OpRecord>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open("sc-offline", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("ops", { keyPath: "key" });
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

async function store<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  if (!db) throw new Error("no-idb");
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction("ops", mode).objectStore("ops"));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function all(): Promise<OpRecord[]> {
  try {
    return await store("readonly", (s) => s.getAll() as IDBRequest<OpRecord[]>);
  } catch {
    return [...memory.values()];
  }
}
async function get(key: string): Promise<OpRecord | undefined> {
  try {
    return await store("readonly", (s) => s.get(key) as IDBRequest<OpRecord | undefined>);
  } catch {
    return memory.get(key);
  }
}
async function put(rec: OpRecord) {
  try {
    await store("readwrite", (s) => s.put(rec));
  } catch {
    memory.set(rec.key, rec);
  }
}
async function remove(key: string) {
  try {
    await store("readwrite", (s) => s.delete(key));
  } catch {
    memory.delete(key);
  }
}

let lastSeq = 0;
const nextSeq = () => (lastSeq = Math.max(Date.now() * 1000, lastSeq + 1));

// ─── State for the UI ────────────────────────────────────────────────────────

let state: SyncState = { pending: 0, syncing: false, offline: false, needsLogin: false, failed: 0 };
const listeners = new Set<(s: SyncState) => void>();
const idMapListeners = new Set<(map: Record<string, string>) => void>();

function emit(patch: Partial<SyncState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
}
export function subscribe(fn: (s: SyncState) => void) {
  listeners.add(fn);
  fn(state);
  return () => void listeners.delete(fn);
}
/** Called when the server kept a different session id (the day was already started elsewhere). */
export function onIdMap(fn: (map: Record<string, string>) => void) {
  idMapListeners.add(fn);
  return () => void idMapListeners.delete(fn);
}

// ─── Public API ──────────────────────────────────────────────────────────────

let flushTimer: ReturnType<typeof setTimeout> | null = null;

// Session ids the server replaced (phone id → server id), so a change made under the old id still lands.
const ALIAS_KEY = "sc-offline-aliases";
function aliases(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(ALIAS_KEY) ?? "{}");
  } catch {
    return {};
  }
}
function addAliases(map: Record<string, string>) {
  try {
    localStorage.setItem(ALIAS_KEY, JSON.stringify({ ...aliases(), ...map }));
  } catch {}
}

/** Store a change on the phone and send it soon. Only the latest value per set/note/meta is kept. */
export async function enqueue(input: Op) {
  const alias = aliases()[input.sessionId];
  const op = alias ? ({ ...input, sessionId: alias } as Op) : input;
  const key = opKey(op);
  let next = op;
  if (op.type === "meta") {
    const prev = await get(key);
    if (prev && prev.op.type === "meta") next = { ...op, patch: { ...prev.op.patch, ...op.patch } };
  }
  await put({ key, sessionId: op.sessionId, op: next, seq: nextSeq(), synced: false, ts: Date.now() });
  emit({ pending: (await all()).filter((r) => !r.synced).length });
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => void flush(), 250);
}

/** Everything stored for a session (synced or not), oldest first. */
export async function recordsFor(sessionId: string): Promise<OpRecord[]> {
  const id = aliases()[sessionId] ?? sessionId;
  return (await all()).filter((r) => r.sessionId === id).sort((a, b) => a.seq - b.seq);
}

/** A session started on this phone for that week/day (it may not have reached the server yet). */
export async function localStart(week: number, day: StrengthDay): Promise<OpRecord | undefined> {
  return (await all())
    .filter((r) => r.op.type === "start" && r.op.week === week && r.op.day === day)
    .sort((a, b) => b.seq - a.seq)[0];
}

/** True when the server has never seen this session (its start is still only on the phone). */
export async function isLocalOnly(sessionId: string): Promise<boolean> {
  const start = await get(`${sessionId}|start`);
  return !!start && !start.synced;
}

export async function forgetSession(sessionId: string) {
  for (const r of await recordsFor(sessionId)) await remove(r.key);
  emit({ pending: (await all()).filter((r) => !r.synced).length });
}

let running: Promise<void> | null = null;
let again = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let backoff = 0;

/** Send pending changes now. Safe to call any time; concurrent calls coalesce. */
export function flush(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = sendPending().finally(() => {
    running = null;
    if (again) {
      again = false;
      void flush();
    }
  });
  return running;
}

async function sendPending() {
  const pending = (await all()).filter((r) => !r.synced).sort((a, b) => a.seq - b.seq);
  emit({ pending: pending.length });
  if (!pending.length) return emit({ syncing: false, offline: false });
  emit({ syncing: true });
  try {
    const ctl = new AbortController();
    const timeout = setTimeout(() => ctl.abort(), 15000);
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ops: pending.map((r) => ({ key: r.key, ...r.op })) }),
      signal: ctl.signal,
      cache: "no-store",
    }).finally(() => clearTimeout(timeout));
    if (res.redirected && new URL(res.url).pathname.startsWith("/login")) {
      emit({ needsLogin: true });
      throw new Error("login");
    }
    const json = (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null;
    if (!res.ok || !json?.ok) throw new Error(json?.error ?? `HTTP ${res.status}`);

    const idMap: Record<string, string> = json.idMap ?? {};
    const failed = new Set<string>(json.failed ?? []);
    if (Object.keys(idMap).length) {
      addAliases(idMap);
      await remap(idMap);
      idMapListeners.forEach((l) => l(idMap));
    }
    // Mark as synced unless it changed while the request was in flight.
    for (const r of pending) {
      const key = rekey(r.key, idMap);
      const cur = await get(key);
      if (cur && cur.seq === r.seq) await put({ ...cur, synced: true });
    }
    backoff = 0;
    emit({ syncing: false, offline: false, needsLogin: false, failed: state.failed + failed.size });
    refreshCachedPage();
  } catch {
    emit({ syncing: false, offline: true });
    backoff = Math.min(backoff ? backoff * 2 : 4000, 60000);
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => void flush(), backoff);
  }
  const left = (await all()).filter((r) => !r.synced).length;
  emit({ pending: left });
  if (left && !state.offline) again = true;
}

const rekey = (key: string, idMap: Record<string, string>) => {
  const [sid, ...rest] = key.split("|");
  return idMap[sid] ? [idMap[sid], ...rest].join("|") : key;
};

async function remap(idMap: Record<string, string>) {
  for (const r of await all()) {
    const to = idMap[r.sessionId];
    if (!to) continue;
    const op = { ...r.op, sessionId: to } as Op;
    await remove(r.key);
    await put({ ...r, key: opKey(op), sessionId: to, op });
  }
}

/** After a sync, refresh the offline copy of the page so it matches the server. */
function refreshCachedPage() {
  try {
    navigator.serviceWorker?.controller?.postMessage({ type: "refresh", urls: [location.pathname] });
  } catch {}
}

let started = false;
/** Retry on reconnect, when the app comes back to the foreground, and every 30 s while something is pending. */
export function startAutoSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("online", () => void flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flush();
  });
  setInterval(() => {
    if (state.pending) void flush();
  }, 30000);
  void (async () => {
    // Drop journal entries that are synced and old.
    const now = Date.now();
    for (const r of await all()) if (r.synced && now - r.ts > JOURNAL_MS) await remove(r.key);
    await flush();
  })();
}
