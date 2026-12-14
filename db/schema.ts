// Mirrors db/migrations/0001_init.sql (the SQL file is the source of truth).
import { pgTable, uuid, text, numeric, date, timestamp, integer, boolean, primaryKey, unique } from "drizzle-orm/pg-core";

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  startDate: date("start_date").notNull(),
  bodyweight: numeric("bodyweight", { precision: 5, scale: 1 }),
  squat1rm: numeric("squat_1rm", { precision: 6, scale: 1 }),
  deadlift1rm: numeric("deadlift_1rm", { precision: 6, scale: 1 }),
  bench1rm: numeric("bench_1rm", { precision: 6, scale: 1 }),
  hangSnatch1rm: numeric("hang_snatch_1rm", { precision: 6, scale: 1 }),
  hangClean1rm: numeric("hang_clean_1rm", { precision: 6, scale: 1 }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  kind: text("kind").$type<"strength" | "conditioning" | "mat">().notNull(),
  week: integer("week").notNull(),
  day: text("day"),
  date: date("date").notNull(),
  status: text("status").$type<"in_progress" | "completed">().notNull().default("in_progress"),
  readiness: text("readiness").$type<"green" | "amber" | "red">(),
  cmjCm: numeric("cmj_cm", { precision: 5, scale: 1 }),
  bodyweight: numeric("bodyweight", { precision: 5, scale: 1 }),
  sessionRpe: numeric("session_rpe", { precision: 3, scale: 1 }),
  durationMin: integer("duration_min"),
  protocol: text("protocol"),
  avgHr: integer("avg_hr"),
  maxHr: integer("max_hr"),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const setLogs = pgTable(
  "set_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
    exerciseKey: text("exercise_key").notNull(),
    exerciseName: text("exercise_name").notNull(),
    setNumber: integer("set_number").notNull(),
    weightKg: numeric("weight_kg", { precision: 6, scale: 2 }),
    reps: text("reps"),
    rpe: numeric("rpe", { precision: 3, scale: 1 }),
    done: boolean("done").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("set_logs_uq").on(t.sessionId, t.exerciseKey, t.setNumber)],
);

export const exerciseNotes = pgTable(
  "exercise_notes",
  {
    sessionId: uuid("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
    exerciseKey: text("exercise_key").notNull(),
    note: text("note").notNull(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.exerciseKey] })],
);

export const weeklyReviews = pgTable("weekly_reviews", {
  week: integer("week").primaryKey(),
  weekStart: date("week_start").notNull(),
  model: text("model").notNull(),
  content: text("content").notNull(),
  inputSummary: text("input_summary").notNull(),
  source: text("source").$type<"schedule" | "manual">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Session = typeof sessions.$inferSelect;
export type SetLog = typeof setLogs.$inferSelect;
export type WeeklyReview = typeof weeklyReviews.$inferSelect;
