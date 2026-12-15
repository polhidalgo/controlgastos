import "server-only";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { exerciseNotes, exerciseSwaps, oneRms, sessions, setLogs, settings, weeklyReviews, type Session, type SetLog } from "@/db/schema";
import { computeOneRms, type OneRmInfo, type OneRmSetRow } from "./one-rm";
import { getActiveProgram } from "./active-program";
import type { ProgramModel } from "./program-model";

export type AppSettings = {
  /** Monday of week 1 of the active program. */
  startDate: string;
  bodyweight: number | null;
  /** Max heart rate used for the HR zones of imported workouts. */
  maxHr: number | null;
  /** 1RMs in force: the typed number, raised by any logged set that estimates higher (never lowered). */
  oneRms: Record<string, number | null>;
  oneRmInfo: Record<string, OneRmInfo>;
  /** When each 1RM was last typed (sets saved before it don't count). */
  oneRmSince: Partial<Record<string, string>>;
};

const num = (v: string | null | undefined) => (v == null || v === "" ? null : Number(v));

export type OneRmScope = {
  /** Leave this session out, so a session's own sets don't move its targets while you log it. */
  excludeSessionId?: string;
  /** Only sets from weeks before this one (the 1RMs in force when that week started). */
  beforeWeek?: number;
  /** Only sets up to this week. */
  untilWeek?: number;
};

/** Done strength sets (any program) of exercises that raise a 1RM, with what computeOneRms needs. */
export async function getOneRmSets(names?: string[]): Promise<OneRmSetRow[]> {
  const exerciseNames = names ?? (await getActiveProgram()).lifts.flatMap((l) => l.exercises);
  if (!exerciseNames.length) return [];
  const rows = await db
    .select({ log: setLogs, date: sessions.date, week: sessions.week, day: sessions.day, bodyweight: sessions.bodyweight, programId: sessions.programId })
    .from(setLogs)
    .innerJoin(sessions, eq(setLogs.sessionId, sessions.id))
    .where(and(inArray(setLogs.exerciseName, exerciseNames), eq(setLogs.done, true), eq(sessions.kind, "strength")));
  return rows.map((r) => ({
    exerciseName: r.log.exerciseName,
    weightKg: num(r.log.weightKg),
    reps: r.log.reps,
    rpe: num(r.log.rpe),
    done: r.log.done,
    sessionId: r.log.sessionId,
    programId: r.programId,
    week: r.week,
    day: r.day,
    date: r.date,
    bodyweight: num(r.bodyweight),
    updatedAt: r.log.updatedAt.toISOString(),
  }));
}

/**
 * Week scopes are about the active program: its own sets by week; sets of other programs count as "before"
 * when they were done before it started (1RMs carry over from one program to the next).
 */
export const scopeSets = (sets: OneRmSetRow[], scope: OneRmScope = {}, program?: { id: string; startDate: string }) =>
  sets.filter((s) => {
    if (s.sessionId === scope.excludeSessionId) return false;
    if (scope.beforeWeek == null && scope.untilWeek == null) return true;
    if (program && s.programId !== program.id) return s.date < program.startDate;
    return (scope.beforeWeek == null || s.week < scope.beforeWeek) && (scope.untilWeek == null || s.week <= scope.untilWeek);
  });

export async function getOneRmManual(): Promise<{ manual: Record<string, number | null>; since: Record<string, string> }> {
  const rows = await db.select().from(oneRms);
  const manual: Record<string, number | null> = {};
  const since: Record<string, string> = {};
  for (const r of rows) {
    manual[r.key] = num(r.manual);
    if (r.since) since[r.key] = r.since.toISOString();
  }
  return { manual, since };
}

/** Settings and the 1RMs in force; `forProgram` measures them for another program (its export), else the active one. */
export async function getSettings(scope: OneRmScope = {}, forProgram?: ProgramModel): Promise<AppSettings> {
  const program = forProgram ?? (await getActiveProgram());
  const [[row], sets, { manual, since }] = await Promise.all([
    db.select().from(settings).where(eq(settings.id, 1)),
    getOneRmSets(program.lifts.flatMap((l) => l.exercises)),
    getOneRmManual(),
  ]);
  const bodyweight = num(row?.bodyweight);
  const oneRmInfo = computeOneRms(program.lifts, manual, since, scopeSets(sets, scope, program), bodyweight);
  return {
    startDate: program.startDate,
    bodyweight,
    maxHr: row?.maxHr ?? null,
    oneRms: Object.fromEntries(program.lifts.map((l) => [l.key, oneRmInfo[l.key].value])),
    oneRmInfo,
    oneRmSince: since,
  };
}

const inProgram = async (programId?: string) => eq(sessions.programId, programId ?? (await getActiveProgram()).id);

export async function getWeekSessions(week: number, programId?: string): Promise<Session[]> {
  return db
    .select()
    .from(sessions)
    .where(and(eq(sessions.week, week), await inProgram(programId)))
    .orderBy(asc(sessions.date), asc(sessions.createdAt));
}

/** Sessions of the active program (or the one given), newest first. */
export async function getAllSessions(programId?: string): Promise<Session[]> {
  return db.select().from(sessions).where(await inProgram(programId)).orderBy(desc(sessions.date), desc(sessions.createdAt));
}

export async function getSessionById(id: string): Promise<Session | undefined> {
  const [row] = await db.select().from(sessions).where(eq(sessions.id, id));
  return row;
}

export async function getPlannedSession(kind: "strength" | "conditioning", week: number, day: string, programId?: string) {
  const [row] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.kind, kind), eq(sessions.week, week), eq(sessions.day, day), await inProgram(programId)));
  return row;
}

export async function getSessionLogs(sessionId: string) {
  const [sets, notes, swaps] = await Promise.all([
    db.select().from(setLogs).where(eq(setLogs.sessionId, sessionId)),
    db.select().from(exerciseNotes).where(eq(exerciseNotes.sessionId, sessionId)),
    db.select().from(exerciseSwaps).where(eq(exerciseSwaps.sessionId, sessionId)),
  ]);
  return { sets, notes, swaps };
}

export type SwapRecord = { sessionId: string; programId: string; exerciseKey: string; exerciseName: string; week: number; day: string | null; date: string };

/**
 * ⇄ Swaps with their session's program/week/day/date, newest first. `programId` limits them to one program
 * (the weekly review); without it every program's swaps come back (suggestions in the logger).
 */
export async function getAllSwaps(programId?: string): Promise<SwapRecord[]> {
  const q = db
    .select({
      sessionId: exerciseSwaps.sessionId,
      programId: sessions.programId,
      exerciseKey: exerciseSwaps.exerciseKey,
      exerciseName: exerciseSwaps.exerciseName,
      week: sessions.week,
      day: sessions.day,
      date: sessions.date,
    })
    .from(exerciseSwaps)
    .innerJoin(sessions, eq(exerciseSwaps.sessionId, sessions.id));
  return (programId ? q.where(eq(sessions.programId, programId)) : q).orderBy(desc(sessions.date), desc(exerciseSwaps.updatedAt));
}

export type LastPerformance = {
  date: string;
  week: number;
  day: string | null;
  sets: { weightKg: number | null; reps: string | null; rpe: number | null }[];
};

/**
 * Most recent logged sets of each exercise name, from sessions other than `excludeSessionId`.
 * `"all"` returns every name ever logged (the logger needs them for exercises swapped in on the phone).
 */
export async function getLastPerformance(names: string[] | "all", excludeSessionId?: string): Promise<Record<string, LastPerformance>> {
  if (names !== "all" && names.length === 0) return {};
  const where = [eq(setLogs.done, true)];
  if (names !== "all") where.push(inArray(setLogs.exerciseName, names));
  if (excludeSessionId) where.push(ne(setLogs.sessionId, excludeSessionId));
  const rows = await db
    .select({ log: setLogs, date: sessions.date, week: sessions.week, day: sessions.day })
    .from(setLogs)
    .innerJoin(sessions, eq(setLogs.sessionId, sessions.id))
    .where(and(...where))
    .orderBy(desc(sessions.date), desc(sessions.createdAt), asc(setLogs.setNumber));

  const out: Record<string, LastPerformance & { sessionId: string }> = {};
  for (const r of rows) {
    const name = r.log.exerciseName;
    const cur = out[name];
    if (cur && cur.sessionId !== r.log.sessionId) continue; // only the latest session per name
    const entry = cur ?? { sessionId: r.log.sessionId, date: r.date, week: r.week, day: r.day, sets: [] };
    entry.sets.push({ weightKg: num(r.log.weightKg), reps: r.log.reps, rpe: num(r.log.rpe) });
    out[name] = entry;
  }
  return out;
}

/** Set logs of the active program (or the one given) joined with their session, oldest first. */
export async function getAllSetLogs(programId?: string): Promise<(SetLog & { date: string; week: number; day: string | null })[]> {
  const rows = await db
    .select({ log: setLogs, date: sessions.date, week: sessions.week, day: sessions.day })
    .from(setLogs)
    .innerJoin(sessions, eq(setLogs.sessionId, sessions.id))
    .where(await inProgram(programId))
    .orderBy(asc(sessions.date), asc(setLogs.exerciseKey), asc(setLogs.setNumber));
  return rows.map((r) => ({ ...r.log, date: r.date, week: r.week, day: r.day }));
}

/** Exercise notes of the active program (or the one given) with their session's week/day/date. */
export async function getAllExerciseNotes(programId?: string) {
  return db
    .select({
      sessionId: exerciseNotes.sessionId,
      exerciseKey: exerciseNotes.exerciseKey,
      note: exerciseNotes.note,
      week: sessions.week,
      day: sessions.day,
      date: sessions.date,
    })
    .from(exerciseNotes)
    .innerJoin(sessions, eq(exerciseNotes.sessionId, sessions.id))
    .where(await inProgram(programId))
    .orderBy(asc(sessions.date));
}

const reviewsOf = async (programId?: string) => eq(weeklyReviews.programId, programId ?? (await getActiveProgram()).id);

export async function getReviews(programId?: string) {
  return db.select().from(weeklyReviews).where(await reviewsOf(programId)).orderBy(desc(weeklyReviews.week));
}

export async function getReview(week: number, programId?: string) {
  const [row] = await db.select().from(weeklyReviews).where(and(eq(weeklyReviews.week, week), await reviewsOf(programId)));
  return row;
}
