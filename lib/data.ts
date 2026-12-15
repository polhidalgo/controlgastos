import "server-only";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { exerciseNotes, exerciseSwaps, sessions, setLogs, settings, weeklyReviews, type Session, type SetLog } from "@/db/schema";
import type { OneRmKey } from "./program";
import { computeOneRms, ONE_RM_EXERCISES, ONE_RM_KEYS, type OneRmInfo, type OneRmSetRow } from "./one-rm";

export type AppSettings = {
  startDate: string;
  bodyweight: number | null;
  /** Max heart rate used for the HR zones of imported workouts. */
  maxHr: number | null;
  /** 1RMs in force: the typed number, raised by any logged set that estimates higher (never lowered). */
  oneRms: Record<OneRmKey, number | null>;
  oneRmInfo: Record<OneRmKey, OneRmInfo>;
  /** When each 1RM was last typed (sets saved before it don't count). */
  oneRmSince: Partial<Record<OneRmKey, string>>;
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

/** Done sets of the lifts that have a 1RM, with what computeOneRms needs. */
export async function getOneRmSets(): Promise<OneRmSetRow[]> {
  const rows = await db
    .select({ log: setLogs, date: sessions.date, week: sessions.week, day: sessions.day, bodyweight: sessions.bodyweight })
    .from(setLogs)
    .innerJoin(sessions, eq(setLogs.sessionId, sessions.id))
    .where(and(inArray(setLogs.exerciseName, ONE_RM_EXERCISES), eq(setLogs.done, true), eq(sessions.kind, "strength")));
  return rows.map((r) => ({
    exerciseName: r.log.exerciseName,
    weightKg: num(r.log.weightKg),
    reps: r.log.reps,
    rpe: num(r.log.rpe),
    done: r.log.done,
    sessionId: r.log.sessionId,
    week: r.week,
    day: r.day,
    date: r.date,
    bodyweight: num(r.bodyweight),
    updatedAt: r.log.updatedAt.toISOString(),
  }));
}

export const scopeSets = (sets: OneRmSetRow[], scope: OneRmScope = {}) =>
  sets.filter(
    (s) =>
      s.sessionId !== scope.excludeSessionId &&
      (scope.beforeWeek == null || s.week < scope.beforeWeek) &&
      (scope.untilWeek == null || s.week <= scope.untilWeek),
  );

export async function getSettings(scope: OneRmScope = {}): Promise<AppSettings> {
  const [[row], sets] = await Promise.all([db.select().from(settings).where(eq(settings.id, 1)), getOneRmSets()]);
  const bodyweight = num(row?.bodyweight);
  const manual: Record<OneRmKey, number | null> = {
    squat: num(row?.squat1rm),
    deadlift: num(row?.deadlift1rm),
    bench: num(row?.bench1rm),
    hangSnatch: num(row?.hangSnatch1rm),
    hangClean: num(row?.hangClean1rm),
    powerClean: num(row?.powerClean1rm),
    pullUp: num(row?.pullUp1rm),
    bss: num(row?.bss1rm),
  };
  const oneRmInfo = computeOneRms(manual, row?.oneRmSince ?? {}, scopeSets(sets, scope), bodyweight);
  return {
    startDate: row?.startDate ?? "2026-12-14",
    bodyweight,
    maxHr: row?.maxHr ?? null,
    oneRms: Object.fromEntries(ONE_RM_KEYS.map((k) => [k, oneRmInfo[k].value])) as Record<OneRmKey, number | null>,
    oneRmInfo,
    oneRmSince: row?.oneRmSince ?? {},
  };
}

export async function getWeekSessions(week: number): Promise<Session[]> {
  return db.select().from(sessions).where(eq(sessions.week, week)).orderBy(asc(sessions.date), asc(sessions.createdAt));
}

export async function getAllSessions(): Promise<Session[]> {
  return db.select().from(sessions).orderBy(desc(sessions.date), desc(sessions.createdAt));
}

export async function getSessionById(id: string): Promise<Session | undefined> {
  const [row] = await db.select().from(sessions).where(eq(sessions.id, id));
  return row;
}

export async function getPlannedSession(kind: "strength" | "conditioning", week: number, day: string) {
  const [row] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.kind, kind), eq(sessions.week, week), eq(sessions.day, day)));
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

export type SwapRecord = { sessionId: string; exerciseKey: string; exerciseName: string; week: number; day: string | null; date: string };

/** Every ⇄ Swap with its session's week/day/date, newest first (suggestions in the logger, the weekly review). */
export async function getAllSwaps(): Promise<SwapRecord[]> {
  return db
    .select({
      sessionId: exerciseSwaps.sessionId,
      exerciseKey: exerciseSwaps.exerciseKey,
      exerciseName: exerciseSwaps.exerciseName,
      week: sessions.week,
      day: sessions.day,
      date: sessions.date,
    })
    .from(exerciseSwaps)
    .innerJoin(sessions, eq(exerciseSwaps.sessionId, sessions.id))
    .orderBy(desc(sessions.date), desc(exerciseSwaps.updatedAt));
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

/** All set logs joined with their session, oldest first (for progress charts and reviews). */
export async function getAllSetLogs(): Promise<(SetLog & { date: string; week: number; day: string | null })[]> {
  const rows = await db
    .select({ log: setLogs, date: sessions.date, week: sessions.week, day: sessions.day })
    .from(setLogs)
    .innerJoin(sessions, eq(setLogs.sessionId, sessions.id))
    .orderBy(asc(sessions.date), asc(setLogs.exerciseKey), asc(setLogs.setNumber));
  return rows.map((r) => ({ ...r.log, date: r.date, week: r.week, day: r.day }));
}

/** Every exercise note with the week/day/date of its session (for the weekly review). */
export async function getAllExerciseNotes() {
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
    .orderBy(asc(sessions.date));
}

export async function getReviews() {
  return db.select().from(weeklyReviews).orderBy(desc(weeklyReviews.week));
}

export async function getReview(week: number) {
  const [row] = await db.select().from(weeklyReviews).where(eq(weeklyReviews.week, week));
  return row;
}
