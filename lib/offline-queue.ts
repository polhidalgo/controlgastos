import { BATCH_SIZE, mergeSet, newId, opKey, problem, sameSlot, type Change, type Result, type Slot } from "./sync-protocol";
import { legacyChanges, records, removeLegacy, volatileStorage, type Legacy, type RecordState } from "./offline-store";

export type SyncState = {
  initialized: boolean;
  pending: number;
  syncing: boolean;
  offline: boolean;
  needsLogin: boolean;
  volatile: boolean;
  issues: RecordState[];
  waiting: RecordState[];
  legacy: Legacy[];
  legacyError: boolean;
};

const JOURNAL_MS = 36 * 3600 * 1000;
let state: SyncState = {
  initialized: false,
  pending: 0,
  syncing: false,
  offline: false,
  needsLogin: false,
  volatile: false,
  issues: [],
  waiting: [],
  legacy: [],
  legacyError: false,
};
const acceptedListeners = new Set<(op: Change) => void>();
export function onAccepted(fn: (op: Change) => void) {
  acceptedListeners.add(fn);
  return () => void acceptedListeners.delete(fn);
}
export async function hasOutstanding(sessionId: string) {
  return (await records()).some((r) => r.op.sessionId === sessionId && !r.acceptedAt);
}
const listeners = new Set<(s: SyncState) => void>();
function emit(patch: Partial<SyncState>) {
  state = { ...state, ...patch, volatile: volatileStorage() };
  listeners.forEach((l) => l(state));
}
export function subscribe(fn: (s: SyncState) => void) {
  listeners.add(fn);
  fn(state);
  return () => void listeners.delete(fn);
}
function publish(rows: RecordState[]) {
  const waiting = rows.filter((r) => !r.acceptedAt);
  emit({ waiting, pending: waiting.filter((r) => !r.issue).length, issues: waiting.filter((r) => r.issue) });
}
const invalid = (op: Change): RecordState["issue"] => {
  const reason = problem(op);
  return reason ? { id: op.id, status: "rejected", reason } : undefined;
};

let timer: ReturnType<typeof setTimeout> | undefined;
const schedule = (ms: number) => {
  clearTimeout(timer);
  timer = setTimeout(() => void flush(), ms);
};

export async function enqueue(op: Change) {
  const key = opKey(op);
  publish(
    await records((rows) => {
      const old = rows.get(key);
      const pending = old && !old.acceptedAt ? old : undefined;
      const next = pending ? { ...op, base: pending.op.base } : op;
      const conflict = pending?.issue?.status === "conflict" ? { ...pending.issue, id: op.id } : undefined;
      rows.set(key, {
        key,
        op: next,
        updatedAt: Date.now(),
        attempt: pending?.attempt,
        issue: conflict ?? invalid(next),
      });
    }),
  );
  schedule(300);
}

// Only overlay confirmed edits if this snapshot predates the server's ACK.
// Both times come from the server. A fresh page must beat yesterday's journal.
export async function restore(slot: Slot, sessionId: string | undefined, renderedAt: number) {
  const relevant = (await records()).filter((r) => sameSlot(r.op, slot) && (!r.acceptedAt || r.acceptedAt >= renderedAt));
  const id = sessionId ?? relevant.find((r) => r.op.type === "start")?.op.sessionId;
  return relevant.filter((r) => r.op.sessionId === id);
}

export async function confirmed(op: Change) {
  return (await records()).some((r) => r.op.id === op.id && !!r.acceptedAt);
}

export async function forgetSession(sessionId: string) {
  publish(
    await records((rows) => {
      for (const [key, row] of rows) if (row.op.sessionId === sessionId) rows.delete(key);
    }),
  );
}

export async function clearLegacy(items: Legacy[]) {
  await removeLegacy(items);
  emit({ legacy: await legacyChanges() });
}

export async function resolveIssue(row: RecordState, choice: "server" | "device" | "merge") {
  publish(
    await records((rows) => {
      const cur = rows.get(row.key);
      if (!cur?.issue || cur.op.id !== row.op.id) return;
      const { issue, op } = cur;
      if (op.type === "start") {
        // The user explicitly chose to adopt the existing start. Child writes
        // still compare their original values and can conflict independently.
        const to = issue.status === "conflict" ? issue.existingId : undefined;
        const children = [...rows.values()].filter((r) => r.op.sessionId === op.sessionId && r.key !== cur.key);
        if (to && children.some((r) => rows.has(opKey({ ...r.op, sessionId: to })))) return;
        rows.delete(row.key);
        for (const child of children) {
          rows.delete(child.key);
          if (to) {
            const edit = { ...child.op, sessionId: to, id: newId() };
            const key = opKey(edit);
            rows.set(key, { key, op: edit, issue: invalid(edit), updatedAt: Date.now() });
          }
        }
      } else if (choice !== "server" && issue.status === "conflict") {
        // A second remote edit after the dialog opened must conflict again.
        const merged = choice === "merge" ? mergeSet(op, issue.remote) : null;
        if (choice === "merge" && !merged) return;
        const edit: Change = { ...op, id: newId(), base: issue.remote };
        if (edit.type === "set" && merged) edit.value = merged;
        rows.set(cur.key, { key: cur.key, op: edit, issue: invalid(edit), updatedAt: Date.now() });
      } else {
        rows.delete(cur.key);
      }
    }),
  );
  if ((await records()).some((r) => r.op.id === row.op.id && r.issue)) throw new Error("Edit not resolved");
  await flush();
}

// Start must be confirmed before any children. Finish waits for every other
// change in this session, including permanent failures that require user input.
function eligible(r: RecordState, pending: RecordState[]) {
  if (r.issue && !r.attempt) return false;
  if (r.op.type === "start") return true;
  return !pending.some(
    (p) => p.op.sessionId === r.op.sessionId && (p.op.type === "start" || (r.op.type === "finish" && p.op.type !== "finish")),
  );
}

async function takeBatch() {
  const batch: Change[] = [];
  const rows = await records((all) => {
    batch.length = 0;
    const pending = [...all.values()].filter((r) => !r.acceptedAt).sort((a, b) => a.updatedAt - b.updatedAt);
    for (const r of pending) {
      if (!eligible(r, pending)) continue;
      const attempt = r.attempt ?? r.op;
      if (!r.attempt) all.set(r.key, { ...r, attempt });
      batch.push(attempt);
      if (batch.length === BATCH_SIZE) break;
    }
  });
  publish(rows);
  return batch;
}

async function commitResults(batch: Change[], results: Result[], serverTime: number) {
  const byId = new Map(results.map((r) => [r.id, r]));
  if (
    !Number.isFinite(serverTime) ||
    !batch.every((op) => {
      const result = byId.get(op.id);
      return result && ["accepted", "rejected", "conflict"].includes(result.status);
    })
  )
    throw new Error("Incomplete sync response");
  publish(
    await records((rows) => {
      for (const attempt of batch) {
        const key = opKey(attempt);
        const cur = rows.get(key);
        if (!cur || cur.attempt?.id !== attempt.id) continue;
        const result = byId.get(attempt.id)!;
        const latest = cur.op.id === attempt.id;
        const next = { ...cur, attempt: undefined };
        if (result.status === "accepted") {
          if (latest) rows.set(key, { ...next, acceptedAt: serverTime, issue: undefined });
          else rows.set(key, { ...next, op: { ...cur.op, base: attempt.value } });
        } else if (latest || result.status === "conflict") {
          rows.set(key, { ...next, issue: { ...result, id: cur.op.id } });
        } else {
          rows.set(key, { ...next, issue: invalid(cur.op) });
        }
      }
    }),
  );
  for (const op of batch) if (op.type === "finish" && (await confirmed(op))) acceptedListeners.forEach((fn) => fn(op));
}

let backoff = 0;
async function drain() {
  for (;;) {
    const ops = await takeBatch();
    if (!ops.length) return;
    emit({ syncing: true });
    const ctl = new AbortController();
    const timeout = setTimeout(() => ctl.abort(), 15000);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ protocol: 2, ops }),
        signal: ctl.signal,
        cache: "no-store",
      });
      if (res.status === 401 || (res.redirected && new URL(res.url).pathname.startsWith("/login"))) {
        emit({ needsLogin: true });
        throw new Error("login");
      }
      if (!res.ok) throw new Error("Sync unavailable");
      const json = await res.json();
      if (!json?.ok || !Array.isArray(json.results)) throw new Error("Unconfirmed batch");
      await commitResults(ops, json.results, json.serverTime);
      backoff = 0;
      emit({ offline: false, needsLogin: false });
      const urls = new Set(ops.map((o) => `/session/${o.week}/${encodeURIComponent(o.day)}`));
      if (typeof navigator !== "undefined")
        navigator.serviceWorker?.controller?.postMessage({ type: "refresh", urls: ["/", ...urls] });
    } finally {
      clearTimeout(timeout);
    }
  }
}

let running: Promise<void> | undefined;
let again = false;
export function flush(): Promise<void> {
  clearTimeout(timer);
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        if (typeof navigator !== "undefined" && navigator.locks) await navigator.locks.request("sc-offline-v2-send", drain);
        else await drain();
      } while (again);
    } catch {
      emit({ offline: true });
      backoff = Math.min(backoff ? backoff * 2 : 4000, 60000);
      schedule(backoff);
    } finally {
      running = undefined;
      emit({ syncing: false });
    }
  })();
  return running;
}

let started = false;
export function startAutoSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("online", () => void flush());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void flush();
  });
  setInterval(() => {
    if (state.pending && !state.needsLogin) void flush();
  }, 30000);
  const old = legacyChanges()
    .then((legacy) => emit({ legacy }))
    .catch(() => emit({ legacyError: true }));
  const current = records((rows) => {
    for (const [key, r] of rows) if (r.acceptedAt && Date.now() - r.updatedAt > JOURNAL_MS) rows.delete(key);
  }).then(publish);
  void Promise.all([old, current]).then(() => {
    emit({ initialized: true });
    return flush();
  });
}
