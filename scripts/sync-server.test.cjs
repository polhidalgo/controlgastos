// Local SQL integration test. No network, credentials or external database.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");
require("tsx/cjs");
require.cache[require.resolve("server-only")] = { exports: {} };
process.env.SC_DATABASE_URL = "postgresql://test:test@ep-memory.test.invalid/test";

async function localDatabase(t) {
  const db = new PGlite();
  t.after(() => db.close());
  for (const file of fs
    .readdirSync("db/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(fs.readFileSync("db/migrations/" + file, "utf8"));
  // Provide Neon's wire shape; let the real driver and Drizzle decode rows.
  const parsers = Object.fromEntries(
    [16, 17, 20, 21, 23, 25, 26, 114, 700, 701, 1043, 1082, 1114, 1184, 1231, 1700, 2950, 3802].map((id) => [id, (x) => x]),
  );
  async function execute(conn, { query, params }) {
    const result = await conn.query(query, params, { rowMode: "array", parsers });
    return { ...result, command: query.trim().split(" ")[0].toUpperCase(), rowCount: result.affectedRows || result.rows.length };
  }
  t.mock.method(globalThis, "fetch", async (input, opts) => {
    assert.equal(new URL(input.url || input).hostname, "api.test.invalid");
    const message = JSON.parse(opts?.body || (await input.text()));
    if (!message.queries) return Response.json(await execute(db, message));
    return db.transaction(async (tx) => {
      const results = [];
      for (const stmt of message.queries) results.push(await execute(tx, stmt));
      return Response.json({ results });
    });
  });
  return db;
}

test("strength writes check their original slot, preserve conflicts and survive retries", async (t) => {
  const db = await localDatabase(t);
  const { applyOps, deleteIfUnchanged } = require("../lib/sync.ts");
  const programId = "00000000-0000-0000-0000-000000000001";
  const sessionId = crypto.randomUUID();
  const slot = { programId, sessionId, week: 1, day: "A" };
  const send = async (edit) => (await applyOps([{ id: crypto.randomUUID(), base: null, ...slot, ...edit }])).results[0];
  const ok = async (edit) => assert.equal((await send(edit)).status, "accepted");
  const start = {
    type: "start",
    value: { date: "2026-12-18", startedAt: "2026-12-18T01:00:00Z", readiness: "green", cmjCm: null, bodyweight: 79 },
  };
  const a = { weightKg: 100, reps: "6", rpe: null, done: true };
  const set = { type: "set", id: crypto.randomUUID(), exerciseKey: "w1-A-7a", setNumber: 1, value: a };
  await ok(start);
  const duplicate = await send({ ...start, sessionId: crypto.randomUUID() });
  assert.equal(duplicate.status, "conflict");
  assert.equal(duplicate.existingId, sessionId);
  await ok(set);
  const getSet = async () => (await db.query("select * from set_logs")).rows[0];
  const first = await getSet();
  await ok(set);
  assert.deepEqual(await getSet(), first);
  const b = { ...a, weightKg: 115 };
  await ok({ ...set, id: crypto.randomUUID(), base: a, value: b });
  const conflict = await send({ ...set, id: crypto.randomUUID(), base: a, value: { ...a, rpe: 8 } });
  assert.equal(conflict.status, "conflict");
  assert.deepEqual(conflict.remote, b);
  assert.equal((await getSet()).weight_kg, "115.00");
  await ok({ ...set, id: crypto.randomUUID(), base: b, value: { ...b, rpe: 8 } });

  const note = { type: "note", exerciseKey: set.exerciseKey, value: "ok" };
  await ok(note);
  assert.equal((await send({ ...note, value: "stale" })).status, "conflict");
  assert.equal((await send({ ...note, value: "x".repeat(2001) })).status, "rejected");
  await ok({ ...note, base: "ok", value: null });
  const swap = { type: "swap", exerciseKey: set.exerciseKey, value: "Back Squat" };
  await ok(swap);
  assert.equal((await getSet()).exercise_name, swap.value);
  await ok({ ...swap, base: swap.value, value: null });
  assert.equal((await getSet()).exercise_name, "Front Squat with Straps");
  await ok({ type: "cmjCm", value: 36.5 });
  await ok({ type: "readiness", base: "green", value: "amber" });
  await ok(start);
  assert.equal((await db.query("select readiness from sessions")).rows[0].readiness, "amber");
  const finish = { type: "finish", value: { notes: "done", sessionRpe: 8, durationMin: 60 }, completedAt: new Date().toISOString() };
  await ok(finish);
  await ok(finish);
  const snapshot = {
    readiness: "amber",
    cmjCm: 36.5,
    bodyweight: 79,
    finish: finish.value,
    sets: { "w1-A-7a#1": { ...b, rpe: 8 } },
    notes: {},
    swaps: {},
  };
  await ok(note);
  assert.equal(await deleteIfUnchanged(slot, sessionId, snapshot), false);
  assert.equal((await getSet()).weight_kg, "115.00");
  await ok({ ...note, base: "ok", value: null });
  assert.equal((await send({ ...finish, value: { ...finish.value, durationMin: 90 } })).status, "conflict");

  const other = crypto.randomUUID();
  await db.exec("update programs set status='finished'");
  await db.query("insert into programs(id,name,status,start_date) values($1,'New','active','2026-12-21')", [other]);
  assert.equal((await send({ ...note, programId: other })).status, "rejected");
  assert.equal((await send({ ...note, exerciseKey: "w1-B-1" })).status, "rejected");
  assert.equal((await send({ ...note, day: "B" })).status, "rejected");
  const late = { ...start, sessionId: crypto.randomUUID(), day: "B" };
  await ok(late);
  assert.equal((await db.query("select program_id from sessions where day='B'")).rows[0].program_id, programId);
  await ok({ ...start, programId: other, sessionId: crypto.randomUUID() });
  assert.equal((await db.query("select count(*)::int as n from sessions")).rows[0].n, 3);
  assert.equal(await deleteIfUnchanged(slot, sessionId, snapshot), true);
  assert.equal((await send(note)).status, "rejected");
  assert.equal(await getSet(), undefined);
});
