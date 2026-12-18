const { test } = require("node:test");
const assert = require("node:assert/strict");
require("tsx/cjs");
require("fake-indexeddb/auto");
const queue = require("../lib/offline-queue.ts");
const { records, legacyChanges, removeLegacy } = require("../lib/offline-store.ts");
const { BATCH_SIZE } = require("../lib/sync-protocol.ts");
const slot = { programId: crypto.randomUUID(), week: 1, day: "A" };
const edit = (sessionId, values = {}) => ({
  ...slot,
  id: crypto.randomUUID(),
  sessionId,
  type: "note",
  exerciseKey: "w1-A-7a",
  base: null,
  value: "first",
  ...values,
});
const accept = (op) => ({ id: op.id, status: "accepted" });
function transport(t, reply = (ops) => ops.map(accept)) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(url, "/api/sync");
    const { ops, protocol } = JSON.parse(request.body);
    assert.equal(protocol, 2);
    calls.push(ops);
    const results = await reply(ops, calls.length);
    return Response.json({ ok: true, serverTime: 100, results });
  });
  return calls;
}

test("only acknowledged changes can overlay an older snapshot, scoped to this program", async (t) => {
  const sessionId = crypto.randomUUID();
  const op = edit(sessionId);
  transport(t);
  await queue.enqueue(op);
  await queue.flush();
  assert.equal(await queue.confirmed(op), true);
  assert.equal((await queue.restore(slot, sessionId, 101)).length, 0);
  assert.equal((await queue.restore(slot, sessionId, 99)).length, 1);
  assert.equal((await queue.restore({ ...slot, programId: crypto.randomUUID() }, sessionId, 99)).length, 0);
});

test("partial rejection is retained, never marked saved, and corrected without retrying invalid data", async (t) => {
  const sid = crypto.randomUUID();
  const bad = edit(sid);
  const good = edit(sid, { exerciseKey: "w1-A-4a" });
  const calls = transport(t, (ops) =>
    ops.map((op) => (op.id === bad.id ? { id: op.id, status: "rejected", reason: "Review note" } : accept(op))),
  );
  await queue.enqueue(bad);
  await queue.enqueue(good);
  await queue.flush();
  await queue.flush();
  assert.equal(calls.length, 1);
  assert.equal(await queue.confirmed(bad), false);
  assert.equal(await queue.confirmed(good), true);
  const [rejected] = await queue.restore(slot, sid, 101);
  assert.equal(rejected.issue.reason, "Review note");
  const fixed = edit(sid, { value: "fixed" });
  await queue.enqueue(fixed);
  await queue.flush();
  assert.equal(await queue.confirmed(fixed), true);
});

test("start gates children, a rejected note gates finish, another session still syncs", async (t) => {
  const sid = crypto.randomUUID();
  const calls = transport(t);
  const first = edit(sid, {
    type: "start",
    value: { date: "2026-12-18", startedAt: new Date().toISOString(), readiness: "green", bodyweight: null, cmjCm: null },
  });
  const finish = edit(sid, {
    type: "finish",
    value: { notes: null, durationMin: 42, sessionRpe: 8 },
    completedAt: new Date().toISOString(),
  });
  const other = edit(crypto.randomUUID(), { day: "B" });
  await queue.enqueue(first);
  await queue.enqueue(edit(sid, { value: "x".repeat(2001) }));
  await queue.enqueue(finish);
  await queue.enqueue(other);
  await queue.flush();
  assert.equal(await queue.confirmed(first), true);
  assert.equal(await queue.confirmed(other), true);
  assert.equal(await queue.confirmed(finish), false);
  await queue.enqueue(edit(sid, { value: "fixed" }));
  await queue.flush();
  assert.equal(await queue.confirmed(finish), true);
  assert.deepEqual(
    calls.map((batch) => batch.filter((op) => op.sessionId === sid).map((op) => op.type)),
    [["start"], ["note"], ["finish"]],
  );
});

test("an edit during a request is sent against the acknowledged value before flush resolves", async (t) => {
  const sid = crypto.randomUUID();
  const second = edit(sid, { value: "second" });
  let concurrent;
  const calls = transport(t, async (ops, n) => {
    if (n === 1) {
      await queue.enqueue(second);
      concurrent = queue.flush();
    }
    return ops.map(accept);
  });
  await queue.enqueue(edit(sid));
  await queue.flush();
  assert.equal(await queue.confirmed(second), true);
  await concurrent;
  assert.equal(calls.length, 2);
  assert.equal(calls[1][0].base, "first");
});

test("an incomplete acknowledgement preserves the frozen attempt and the next edit", async (t) => {
  const sid = crypto.randomUUID();
  const first = edit(sid);
  const next = edit(sid, { value: "after signal loss" });
  const calls = transport(t, (ops, n) => (n === 1 ? [] : ops.map(accept)));
  await queue.enqueue(first);
  await queue.flush();
  assert.equal(await queue.confirmed(first), false);
  await queue.enqueue(next);
  await queue.flush();
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls[2][0].base, first.value);
  assert.equal(await queue.confirmed(next), true);
});

test("a conflict needs an explicit decision, checked against the version shown", async (t) => {
  const sid = crypto.randomUUID();
  const op = edit(sid);
  const calls = transport(t, (ops, n) =>
    n === 1 ? [{ id: op.id, status: "conflict", remote: "remote", reason: "Changed" }] : ops.map(accept),
  );
  await queue.enqueue(op);
  await queue.flush();
  await queue.flush();
  assert.equal(calls.length, 1);
  const [row] = await queue.restore(slot, sid, 101);
  await queue.resolveIssue(row, "device");
  assert.equal(calls[1][0].base, "remote");
  assert.notEqual(calls[1][0].id, op.id);
  assert.equal(await queue.hasOutstanding(sid), false);
});

test("bounded batches retain all operations", async (t) => {
  const sid = crypto.randomUUID();
  const calls = transport(t);
  for (let i = 0; i < BATCH_SIZE + 3; i++) await queue.enqueue(edit(sid, { exerciseKey: "test-" + i }));
  await queue.flush();
  assert.deepEqual(
    calls.map((c) => c.length),
    [BATCH_SIZE, 3],
  );
  assert.equal(await queue.hasOutstanding(sid), false);
});

test("unscoped legacy records stay out of the sender and require separate review", async (t) => {
  const calls = transport(t);
  await legacyChanges();
  await new Promise((resolve, reject) => {
    const req = indexedDB.open("sc-offline");
    req.onsuccess = () => {
      const tx = req.result.transaction("ops", "readwrite");
      tx.objectStore("ops").put({ key: "legacy", seq: 42, synced: false, op: { type: "start", week: 1, day: "A" } });
      tx.objectStore("ops").put({ key: "lost", seq: 43, synced: true, op: { type: "note", note: "x".repeat(2001) } });
      tx.oncomplete = () => {
        req.result.close();
        resolve();
      };
      tx.onabort = () => reject(tx.error);
    };
  });
  const saved = await legacyChanges();
  assert.equal(saved.length, 2);
  await queue.flush();
  assert.equal(calls.length, 0);
  await removeLegacy(saved);
  assert.equal((await legacyChanges()).length, 0);
  assert.ok((await records()).every((row) => row.op.programId === slot.programId));
});

test("combine the remote weight with local RPE only when fields are disjoint", async (t) => {
  const { mergeSet } = require("../lib/sync-protocol.ts");
  const sid = crypto.randomUUID();
  const base = { weightKg: 100, reps: "6", rpe: null, done: true };
  const remote = { ...base, weightKg: 115 };
  const op = edit(sid, { type: "set", setNumber: 1, base, value: { ...base, rpe: 8 } });
  const calls = transport(t, (ops, n) => (n === 1 ? [{ id: op.id, status: "conflict", remote, reason: "Changed" }] : ops.map(accept)));
  await queue.enqueue(op);
  await queue.flush();
  const [row] = await queue.restore(slot, sid, 101);
  await queue.resolveIssue(row, "merge");
  assert.deepEqual(calls[1][0].base, remote);
  assert.deepEqual(calls[1][0].value, { ...remote, rpe: 8 });
  assert.equal(mergeSet(op, { ...remote, rpe: 9 }), null);
});

test("a competing start must be adopted before sending child edits", async (t) => {
  const sid = crypto.randomUUID();
  const existingId = crypto.randomUUID();
  const op = edit(sid, {
    type: "start",
    value: {
      readiness: "green",
      date: "2026-12-18",
      startedAt: new Date().toISOString(),
      cmjCm: null,
      bodyweight: 79,
    },
  });
  const calls = transport(t, (ops, n) =>
    n === 1 ? [{ id: op.id, status: "conflict", reason: "Already started", existingId, remote: op.value }] : ops.map(accept),
  );
  await queue.enqueue(op);
  await queue.enqueue(edit(sid));
  await queue.flush();
  assert.equal(calls.length, 1);
  const rows = await queue.restore(slot, sid, 101);
  await queue.resolveIssue(
    rows.find((r) => r.op.type === "start"),
    "server",
  );
  assert.equal(calls[1].length, 1);
  assert.equal(calls[1][0].sessionId, existingId);
  assert.equal(calls[1][0].base, null);
  assert.equal(await queue.hasOutstanding(sid), false);
});

test("a sign-in challenge leaves the write intact until a valid receipt arrives", async (t) => {
  const sid = crypto.randomUUID();
  const first = edit(sid);
  let state;
  const stop = queue.subscribe((v) => {
    state = v;
  });
  t.after(stop);
  let login = true;
  t.mock.method(globalThis, "fetch", async (_, request) => {
    if (login) return Response.json({ ok: false }, { status: 401 });
    return Response.json({ ok: true, serverTime: 100, results: JSON.parse(request.body).ops.map(accept) });
  });
  await queue.enqueue(first);
  await queue.flush();
  assert.equal(state.needsLogin, true);
  assert.equal(await queue.hasOutstanding(sid), true);
  login = false;
  await queue.flush();
  assert.equal(state.needsLogin, false);
  assert.equal(await queue.confirmed(first), true);
});
