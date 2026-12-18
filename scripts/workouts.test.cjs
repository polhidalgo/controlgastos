const { test } = require("node:test");
const assert = require("node:assert/strict");
const { localDatabase } = require("./local-db.cjs");
const { Encoder, Profile } = require("@garmin/fitsdk");
const { parseFit, hrZone } = require("../lib/fit-import.ts");
const { activateProgram, cancelStart, switchNow } = require("../lib/program-switch.ts");
const { importWorkout } = require("../lib/workout-import.ts");
const { getActiveProgram } = require("../lib/active-program.ts");
const { todayISO } = require("../lib/dates.ts");

function fit(day, bpm = 120) {
  const startTime = new Date(day + "T08:00:00Z");
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { manufacturer: "development", product: 1, timeCreated: startTime, type: "activity" });
  for (let i = 0; i < 60; i++) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(+startTime + i * 1000), heartRate: bpm });
  enc.onMesg(Profile.MesgNum.SESSION, {
    timestamp: new Date(+startTime + 60000),
    startTime,
    totalElapsedTime: 60,
    totalTimerTime: 60,
    avgHeartRate: bpm,
    maxHeartRate: bpm,
    sport: "running",
  });
  return enc.close();
}

test("all zone boundaries are inclusive with a synthetic FIT", () => {
  for (const [bpm, z] of [
    [99, 0],
    [100, 1],
    [119, 1],
    [120, 2],
    [140, 3],
    [160, 4],
    [180, 5],
    [205, 5],
  ]) {
    assert.equal(hrZone(bpm, 200), z);
    const value = parseFit(fit("2026-12-15", bpm), 200);
    assert.equal(value.zones[z], 60);
    assert.equal(value.trimp, z);
  }
  assert.throws(
    () => parseFit(new Uint8Array([1, 2, 3]), 200),
    (e) => e.status === 400,
  );
});
test("Brisbane Monday boundary does not follow the server timezone", () => {
  assert.equal(todayISO(new Date("2026-12-20T13:59:59Z")), "2026-12-20");
  assert.equal(todayISO(new Date("2026-12-20T14:00:00Z")), "2026-12-21");
});
test("reimports preserve the original session, another FIT cannot replace it, and switching is atomic", async (t) => {
  const db = await localDatabase(t);
  const program = (await getActiveProgram()).id;
  const a = fit("2026-12-17", 130),
    b = fit("2026-12-18", 169);
  const opts = { target: "conditioning-main" };
  const first = await importWorkout(a, { ...opts, rpe: 4, notes: "first" });
  assert.equal((await importWorkout(a, opts)).sessionId, first.sessionId);
  await assert.rejects(importWorkout(b, opts), (e) => e.status === 409);
  await assert.rejects(importWorkout(a, { target: "mat" }), (e) => e.status === 409);
  await assert.rejects(importWorkout(fit("2026-12-08"), opts), (e) => e.status === 400);
  const get = async (id) => (await db.query("select * from sessions where id=$1", [id])).rows[0];
  const kept = await get(first.sessionId);
  assert.deepEqual([kept.avg_hr, kept.notes, Number(kept.session_rpe)], [130, "first", 4]);
  await db.query("insert into sessions(kind,program_id,week,date,notes) values('mat',$1,1,'2026-12-18','manual')", [program]);
  const mat = await importWorkout(b);
  assert.equal(mat.action, "merged");
  assert.equal((await get(mat.sessionId)).notes, "manual");
  const next = crypto.randomUUID();
  await db.query("insert into programs(id,name) values($1,'Test')", [next]);
  await assert.rejects(activateProgram(next, "2099-01-06", program, "2099-01-04"), /Monday/);
  const planned = "2099-01-05";
  assert.equal(await activateProgram(next, planned, program, "2099-01-04"), "scheduled");
  assert.equal((await getActiveProgram()).id, program);
  await cancelStart(next);
  assert.equal(await switchNow(next, planned, program, true), false);
  assert.equal((await getActiveProgram()).id, program);
  await activateProgram(next, planned, program, "2099-01-04");
  assert.equal(await switchNow(next, planned, program, true), true);
  assert.equal((await getActiveProgram()).id, next);
  assert.equal((await importWorkout(a, opts)).archived, true);
  assert.equal((await importWorkout(b)).archived, true);
  for (const id of [first.sessionId, mat.sessionId]) {
    const row = await get(id);
    assert.equal(row.program_id, program);
    assert.equal(row.week, 1);
  }
  assert.equal((await db.query("select count(*)::int as n from programs where status='active'")).rows[0].n, 1);
});
