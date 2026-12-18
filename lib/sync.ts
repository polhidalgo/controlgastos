import "server-only";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { getProgram } from "./active-program";
import { problem, type Change, type Result, type Version, type Slot, type SessionSnapshot } from "./sync-protocol";
import type { ProgramModel } from "./program-model";

const uuid = (v: unknown): v is string =>
  typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

function binding(op: Slot) {
  return and(
    eq(sessions.kind, "strength"),
    eq(sessions.programId, op.programId),
    eq(sessions.week, op.week),
    eq(sessions.day, op.day),
  );
}

async function start(op: Change & { type: "start" }): Promise<Result> {
  const { id, sessionId, programId, week, day, value } = op;
  // An existing start belongs to the first writer. Never replace readiness,
  // measurement or date on a retry, even if another device started the day.
  await db
    .insert(sessions)
    .values({
      id: sessionId,
      kind: "strength",
      programId,
      week,
      day,
      date: value.date,
      createdAt: new Date(value.startedAt),
      readiness: value.readiness,
      cmjCm: value.cmjCm == null ? null : String(value.cmjCm),
      bodyweight: value.bodyweight == null ? null : String(value.bodyweight),
    })
    .onConflictDoNothing();
  const [row] = await db.select().from(sessions).where(binding(op));
  if (!row) return { id, status: "rejected", reason: "Session ID does not match this program and day." };
  if (row.id === sessionId) return { id, status: "accepted" };
  return {
    id,
    status: "conflict",
    reason: "Another device started this session. Use its start and check each pending edit.",
    existingId: row.id,
    remote: {
      date: row.date,
      startedAt: row.createdAt.toISOString(),
      readiness: row.readiness ?? value.readiness,
      bodyweight: row.bodyweight == null ? null : Number(row.bodyweight),
      cmjCm: row.cmjCm == null ? null : Number(row.cmjCm),
    },
  };
}

// Both statements run in one Neon transaction. The first takes the same row
// lock for every edit to this session. Under READ COMMITTED the next statement
// sees any changes made by the previous lock holder, including child rows.
// SQL NULL for an absent value is normalized to JSON null. An exact replay is
// acknowledged without another UPDATE (in particular, no new 1RM timestamp).
async function compareAndWrite(op: Change, current: SQL, write: SQL): Promise<Result> {
  const { id, sessionId } = op;
  const [locked, result] = await db.batch([
    db
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(binding(op), eq(sessions.id, sessionId)))
      .for("update"),
    db.execute(sql`
      WITH snapshot AS MATERIALIZED (
        SELECT s.id, COALESCE(${current}, 'null'::jsonb) AS before
        FROM sessions s WHERE s.id = ${sessionId} AND s.program_id = ${op.programId}
          AND s.kind = 'strength' AND s.week = ${op.week} AND s.day = ${op.day}
      ), allowed AS (
        SELECT id FROM snapshot
        WHERE before = ${JSON.stringify(op.base)}::jsonb AND before <> ${JSON.stringify(op.value)}::jsonb
      ), ${write}
      SELECT before::text AS previous,
        (before = ${JSON.stringify(op.value)}::jsonb OR EXISTS (SELECT 1 FROM changed)) AS accepted
      FROM snapshot
    `),
  ]);
  if (!locked.length || !result.rows.length)
    return { id, status: "rejected", reason: "The session was deleted or belongs to another program or day." };
  const row = result.rows[0] as { previous: string; accepted: boolean | string };
  if (row.accepted === true || row.accepted === "t") return { id, status: "accepted" };
  return { id, status: "conflict", reason: "This record changed on another device.", remote: JSON.parse(row.previous) as Version };
}

async function apply(op: Change, program: ProgramModel): Promise<Result> {
  const { id, week, day } = op;
  const invalid = (reason: string): Result => ({ id, status: "rejected", reason });
  const issue = problem(op);
  if (issue) return invalid(issue);
  if (
    program.status === "draft" ||
    !Number.isInteger(week) ||
    week < 1 ||
    week > program.weeks ||
    typeof day !== "string" ||
    !program.dayExercises(week, day).length
  )
    return invalid("No strength session for this program, week and day.");
  if (op.type === "start") return start(op);
  if (op.type === "readiness")
    return compareAndWrite(
      op,
      sql`to_jsonb(s.readiness)`,
      sql`changed AS (UPDATE sessions SET readiness = ${op.value} FROM allowed a WHERE sessions.id = a.id RETURNING 1)`,
    );
  if (op.type === "cmjCm")
    return compareAndWrite(
      op,
      sql`to_jsonb(s.cmj_cm)`,
      sql`changed AS (UPDATE sessions SET cmj_cm = ${op.value} FROM allowed a WHERE sessions.id = a.id RETURNING 1)`,
    );
  if (op.type === "finish") {
    const v = op.value;
    return compareAndWrite(
      op,
      sql`CASE WHEN s.status = 'completed' THEN
      jsonb_build_object('sessionRpe', s.session_rpe, 'durationMin', s.duration_min, 'notes', s.notes) END`,
      sql`changed AS (UPDATE sessions SET status = 'completed', session_rpe = ${v.sessionRpe}, duration_min = ${v.durationMin},
      notes = ${v.notes}, completed_at = ${op.completedAt} FROM allowed a WHERE sessions.id = a.id RETURNING 1)`,
    );
  }
  const key = op.exerciseKey;
  const planned = typeof key === "string" && program.dayExercises(week, day).find((e) => e.key === key);
  if (!planned) return invalid("Exercise does not belong to this program and day.");

  if (op.type === "note") {
    const write =
      op.value === null
        ? sql`DELETE FROM exercise_notes n USING allowed a WHERE n.session_id = a.id AND n.exercise_key = ${key}`
        : sql`INSERT INTO exercise_notes (session_id, exercise_key, note) SELECT id, ${key}, ${op.value} FROM allowed
          ON CONFLICT (session_id, exercise_key) DO UPDATE SET note = excluded.note`;
    return compareAndWrite(
      op,
      sql`(SELECT to_jsonb(note) FROM exercise_notes WHERE session_id = s.id AND exercise_key = ${key})`,
      sql`changed AS (${write} RETURNING 1)`,
    );
  }

  const swap = sql`(SELECT exercise_name FROM exercise_swaps WHERE session_id = s.id AND exercise_key = ${key})`;
  if (op.type === "swap") {
    const write =
      op.value === null
        ? sql`DELETE FROM exercise_swaps x USING allowed a WHERE x.session_id = a.id AND x.exercise_key = ${key}`
        : sql`INSERT INTO exercise_swaps (session_id, exercise_key, exercise_name) SELECT id, ${key}, ${op.value} FROM allowed
          ON CONFLICT (session_id, exercise_key) DO UPDATE SET exercise_name = excluded.exercise_name, updated_at = now()`;
    return compareAndWrite(
      op,
      sql`to_jsonb(${swap})`,
      sql`changed AS (${write} RETURNING 1),
      renamed AS (UPDATE set_logs l SET exercise_name = ${op.value ?? planned.name}
        FROM allowed a WHERE l.session_id = a.id AND l.exercise_key = ${key})`,
    );
  }
  if (op.type !== "set") return invalid("Unknown edit.");
  const v = op.value;
  // A stale client cannot undo a swap by updating RPE. The server owns the name.
  return compareAndWrite(
    op,
    sql`(SELECT jsonb_build_object('weightKg', weight_kg, 'reps', reps, 'rpe', rpe, 'done', done)
    FROM set_logs WHERE session_id = s.id AND exercise_key = ${key} AND set_number = ${op.setNumber})`,
    sql`changed AS (
    INSERT INTO set_logs (session_id, exercise_key, set_number, exercise_name, weight_kg, reps, rpe, done)
    SELECT s.id, ${key}, ${op.setNumber}, COALESCE(${swap}, ${planned.name}), ${v.weightKg}, ${v.reps}, ${v.rpe}, ${v.done}
    FROM allowed s
    ON CONFLICT (session_id, exercise_key, set_number) DO UPDATE SET
      weight_kg = excluded.weight_kg, reps = excluded.reps, rpe = excluded.rpe, done = excluded.done,
      exercise_name = excluded.exercise_name, updated_at = now() RETURNING 1
  )`,
  );
}

export async function applyOps(ops: unknown[]) {
  const results: Result[] = [];
  const programs = new Map<string, Awaited<ReturnType<typeof getProgram>>>();
  const blocked = new Set<string>();
  for (const raw of ops) {
    const op = raw as Change;
    if (!op || !uuid(op.id) || !uuid(op.sessionId) || !uuid(op.programId) || !("base" in op)) {
      results.push({ id: uuid(op?.id) ? op.id : "", status: "rejected", reason: "Missing edit identity or version." });
      continue;
    }
    if (!programs.has(op.programId)) programs.set(op.programId, await getProgram(op.programId));
    const program = programs.get(op.programId);
    let result: Result;
    try {
      if (!program) result = { id: op.id, status: "rejected", reason: "Program no longer exists." };
      else if (op.type === "finish" && blocked.has(op.sessionId))
        result = { id: op.id, status: "rejected", reason: "Resolve the other edits before finishing." };
      else result = await apply(op, program);
    } catch (e) {
      const err = e as { code?: string; cause?: { code?: string } };
      if (!/^2[23]/.test(err.cause?.code ?? err.code ?? "")) throw e;
      result = { id: op.id, status: "rejected", reason: "Invalid value or deleted session. Review this edit." };
    }
    if (result.status !== "accepted") blocked.add(op.sessionId);
    results.push(result);
  }
  return { results, serverTime: Date.now() };
}

// Deletion stays online-only. Compare the complete visible session, including
// the absence of rows. A new note or extra set on another phone blocks deletion.
export async function deleteIfUnchanged(slot: Slot, sessionId: string, expected: SessionSnapshot) {
  const [locked, deleted] = await db.batch([
    db
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(binding(slot), eq(sessions.id, sessionId)))
      .for("update"),
    db.execute(sql`DELETE FROM sessions s
      WHERE s.id = ${sessionId} AND s.kind = 'strength' AND s.program_id = ${slot.programId}
        AND s.week = ${slot.week} AND s.day = ${slot.day}
        AND jsonb_build_object(
          'readiness', s.readiness, 'cmjCm', s.cmj_cm, 'bodyweight', s.bodyweight,
          'finish', CASE WHEN s.status = 'completed' THEN jsonb_build_object(
            'sessionRpe', s.session_rpe, 'durationMin', s.duration_min, 'notes', s.notes) END,
          'sets', COALESCE((SELECT jsonb_object_agg(exercise_key || '#' || set_number, jsonb_build_object(
            'weightKg', weight_kg, 'reps', reps, 'rpe', rpe, 'done', done)) FROM set_logs WHERE session_id = s.id), '{}'::jsonb),
          'notes', COALESCE((SELECT jsonb_object_agg(exercise_key, note) FROM exercise_notes WHERE session_id = s.id), '{}'::jsonb),
          'swaps', COALESCE((SELECT jsonb_object_agg(exercise_key, exercise_name) FROM exercise_swaps WHERE session_id = s.id), '{}'::jsonb)
        ) = ${JSON.stringify(expected)}::jsonb
      RETURNING s.id`),
  ]);
  return locked.length === 1 && deleted.rows.length === 1;
}
