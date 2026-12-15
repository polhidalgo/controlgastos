import "server-only";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { exerciseNotes, sessions, setLogs, settings, weeklyReviews, type Session, type SetLog } from "@/db/schema";
import type { OneRmKey } from "./program";

export type AppSettings = {
  startDate: string;
  bodyweight: number | null;
  /** Max heart rate used for the HR zones of imported workouts. */
  maxHr: number | null;
  oneRms: Record<OneRmKey, number | null>;
};

const num = (v: string | null | undefined) => (v == null || v === "" ? null : Number(v));

export async function getSettings(): Promise<AppSettings> {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  return {
    startDate: row?.startDate ?? "2026-12-14",
    bodyweight: num(row?.bodyweight),
    maxHr: row?.maxHr ?? null,
    oneRms: {
      squat: num(row?.squat1rm),
      deadlift: num(row?.deadlift1rm),
      bench: num(row?.bench1rm),
      hangSnatch: num(row?.hangSnatch1rm),
      hangClean: num(row?.hangClean1rm),
    },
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
  const [sets, notes] = await Promise.all([
    db.select().from(setLogs).where(eq(setLogs.sessionId, sessionId)),
    db.select().from(exerciseNotes).where(eq(exerciseNotes.sessionId, sessionId)),
  ]);
  return { sets, notes };
}

export type LastPerformance = {
  date: string;
  week: number;
  day: string | null;
  sets: { weightKg: number | null; reps: string | null; rpe: number | null }[];
};

/** Most recent logged sets of each exercise name, from sessions other than `excludeSessionId`. */
export async function getLastPerformance(names: string[], excludeSessionId?: string): Promise<Record<string, LastPerformance>> {
  if (names.length === 0) return {};
  const where = [inArray(setLogs.exerciseName, names), eq(setLogs.done, true)];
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
