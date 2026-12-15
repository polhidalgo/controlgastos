// Mirrors db/migrations/*.sql (the SQL files are the source of truth).
import type { ProgramDefinition } from "@/lib/program-format/definition";
import type { Issue } from "@/lib/program-format/definition";
import { pgTable, uuid, text, numeric, date, timestamp, integer, boolean, primaryKey, unique, jsonb } from "drizzle-orm/pg-core";

export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  startDate: date("start_date").notNull(),
  bodyweight: numeric("bodyweight", { precision: 5, scale: 1 }),
  squat1rm: numeric("squat_1rm", { precision: 6, scale: 1 }),
  deadlift1rm: numeric("deadlift_1rm", { precision: 6, scale: 1 }),
  bench1rm: numeric("bench_1rm", { precision: 6, scale: 1 }),
  hangSnatch1rm: numeric("hang_snatch_1rm", { precision: 6, scale: 1 }),
  hangClean1rm: numeric("hang_clean_1rm", { precision: 6, scale: 1 }),
  powerClean1rm: numeric("power_clean_1rm", { precision: 6, scale: 1 }),
  /** Added load (kg on the belt) for one weighted pull-up. */
  pullUp1rm: numeric("pull_up_1rm", { precision: 6, scale: 1 }),
  /** Kg per hand for one Bulgarian split squat. */
  bss1rm: numeric("bss_1rm", { precision: 6, scale: 1 }),
  /** When each 1RM was last typed by hand: sets saved before it don't count towards the auto 1RM. */
  oneRmSince: jsonb("one_rm_since").$type<Record<string, string>>().default({}).notNull(),
  maxHr: integer("max_hr"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Programs (lib/program-format). Program #1 is built in: definition NULL. One is active at a time. */
export const programs = pgTable("programs", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  status: text("status").$type<"draft" | "active" | "finished">().notNull().default("draft"),
  startDate: date("start_date"),
  definition: jsonb("definition").$type<ProgramDefinition>(),
  sourceName: text("source_name"),
  issues: jsonb("issues").$type<Issue[]>().default([]).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

/** 1RMs by lift key, kept across programs. */
export const oneRms = pgTable("one_rms", {
  key: text("key").primaryKey(),
  manual: numeric("manual", { precision: 6, scale: 1 }),
  since: timestamp("since", { withTimezone: true }),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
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
  // Imported heart-rate data (db/migrations/0002_workout_import.sql)
  source: text("source").$type<"zepp-fit">(),
  externalId: text("external_id"),
  device: text("device"),
  startedAt: timestamp("started_at", { withTimezone: true }),
  minHr: integer("min_hr"),
  calories: integer("calories"),
  trainingEffect: numeric("training_effect", { precision: 3, scale: 1 }),
  anaerobicEffect: numeric("anaerobic_effect", { precision: 3, scale: 1 }),
  trainingLoad: integer("training_load"),
  trimp: integer("trimp"),
  hrZones: jsonb("hr_zones").$type<number[]>(),
  hrSeries: jsonb("hr_series").$type<[number, number][]>(),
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

/** ⇄ Swap: the exercise really done in a planned slot of a session (its set_logs carry this name too). */
export const exerciseSwaps = pgTable(
  "exercise_swaps",
  {
    sessionId: uuid("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
    exerciseKey: text("exercise_key").notNull(),
    exerciseName: text("exercise_name").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.exerciseKey] })],
);

export const weeklyReviews = pgTable(
  "weekly_reviews",
  {
  programId: uuid("program_id").notNull().references(() => programs.id, { onDelete: "cascade" }),
  week: integer("week").notNull(),
  weekStart: date("week_start").notNull(),
  model: text("model").notNull(),
  content: text("content").notNull(),
  inputSummary: text("input_summary").notNull(),
  source: text("source").$type<"schedule" | "manual">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.programId, t.week] })],
);

export type Session = typeof sessions.$inferSelect;
export type SetLog = typeof setLogs.$inferSelect;
export type WeeklyReview = typeof weeklyReviews.$inferSelect;
