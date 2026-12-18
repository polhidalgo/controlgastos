import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";

import { db } from "@/db";
import { settings, sessions } from "@/db/schema";

import { programWeek, todayISO } from "./dates";
import { FitImportError, parseFit, type StandardWorkout } from "./fit-import";
import { MAT_TYPES } from "./program-model";
import { getActiveProgram } from "./active-program";

export type ImportTarget = "mat" | "conditioning-main" | "conditioning-optional";

export type ImportOptions = {
  /** Where the workout goes: a mat session (default) or this week's conditioning. */
  target?: ImportTarget;
  programId?: string;
  /** Mat: No-Gi, Gi… Conditioning: "main" or "alternative" (the week's planned option) or free text. */
  type?: string | null;
  rpe?: number | null;
  notes?: string | null;
};

/**
 * The iOS Shortcut sends one choice from a single list. "Conditioning", "Conditioning alt" and
 * "Conditioning optional" pick the conditioning slot; anything else is a mat type.
 */
export function resolveTarget(target: string | null, type: string | null): { target: ImportTarget; type: string | null } {
  if (target && !["mat", "conditioning-main", "conditioning-optional"].includes(target))
    throw new FitImportError("Unknown workout category.");
  if (target === "conditioning-main" || target === "conditioning-optional") return { target, type };
  const t = type?.trim().toLowerCase() ?? "";
  if (!t.startsWith("cond")) return { target: "mat", type };
  if (t.includes("opt")) return { target: "conditioning-optional", type: null };
  return { target: "conditioning-main", type: t.includes("alt") ? "alternative" : null };
}

export type ImportResult = {
  sessionId: string;
  programId: string;
  archived: boolean;
  kind: "mat" | "conditioning";
  week: number;
  action: "created" | "merged" | "updated" | "unchanged";
  summary: string;
  workout: StandardWorkout;
};

const matType = (t: string | null | undefined) => MAT_TYPES.find((m) => m.toLowerCase() === t?.trim().toLowerCase()) ?? null;

/** Parses a .fit file and stores it as a mat or conditioning session (merging with a hand-logged one when it matches). */
export async function importWorkout(bytes: Uint8Array, opts: ImportOptions = {}): Promise<ImportResult> {
  const [program, [prefs]] = await Promise.all([getActiveProgram(), db.select({ max: settings.maxHr }).from(settings).limit(1)]);
  if (opts.programId && opts.programId !== program.id) throw new FitImportError("The program changed. Reload before importing.", 409);
  if (opts.rpe != null && (!Number.isFinite(opts.rpe) || opts.rpe < 1 || opts.rpe > 10))
    throw new FitImportError("RPE must be between 1 and 10.");
  if ((opts.notes?.length ?? 0) > 2000) throw new FitImportError("Notes must fit in 2,000 characters.");
  const w = parseFit(bytes, prefs?.max ?? null);
  const date = todayISO(w.startedAt);
  const week = programWeek(program.startDate, date);
  const rpe = opts.rpe != null && opts.rpe >= 1 && opts.rpe <= 10 ? String(opts.rpe) : null;
  const notes = opts.notes?.trim() || null;

  const metrics = {
    source: "zepp-fit" as const,
    externalId: w.externalId,
    device: w.device,
    startedAt: w.startedAt,
    date,
    durationMin: Math.max(1, Math.round(w.durationSec / 60)),
    avgHr: w.avgHr,
    maxHr: w.maxHr,
    minHr: w.minHr,
    calories: w.calories,
    trainingEffect: w.trainingEffect == null ? null : String(w.trainingEffect),
    anaerobicEffect: w.anaerobicEffect == null ? null : String(w.anaerobicEffect),
    trainingLoad: w.trainingLoad,
    trimp: w.trimp,
    hrZones: w.zones,
    hrSeries: w.series,
    status: "completed" as const,
  };

  const target = opts.target ?? "mat";
  const kind = target === "mat" ? ("mat" as const) : ("conditioning" as const);
  const day = kind === "mat" ? null : target === "conditioning-optional" ? "optional" : "main";
  const [existing] = await db.select().from(sessions).where(eq(sessions.externalId, w.externalId));
  if (existing && (existing.kind !== kind || existing.day !== day))
    throw new FitImportError(
      `Already saved on ${existing.date} as ${existing.kind} ${existing.day ?? ""}. The original workout was kept.`,
      409,
    );
  if (existing && existing.programId !== program.id) {
    return {
      sessionId: existing.id,
      programId: existing.programId,
      archived: true,
      kind,
      week: existing.week,
      action: "unchanged",
      summary: `Already saved in the archived program (week ${existing.week}). Original record kept.`,
      workout: w,
    };
  }
  if (week < 1 || week > program.weeks)
    throw new FitImportError(`${date} falls outside the active ${program.weeks}-week program. Check the file and program dates.`);
  const plan = program.conditioningWeek(week);
  const key = opts.type?.trim().toLowerCase();
  const protocol =
    kind === "mat"
      ? matType(opts.type)
      : day === "optional"
        ? plan?.optional
        : key === "alternative" || key === "alt"
          ? plan?.alternative
          : !key || key === "main"
            ? plan?.main
            : opts.type?.trim();
  if (kind === "conditioning" && (!plan || !protocol))
    throw new FitImportError(`No ${day} conditioning prescription in week ${week}.`);
  const matches = existing
    ? [existing]
    : await db
        .select()
        .from(sessions)
        .where(
          and(
            eq(sessions.programId, program.id),
            eq(sessions.kind, kind),
            day ? and(eq(sessions.week, week), eq(sessions.day, day)) : and(eq(sessions.date, date), isNull(sessions.externalId)),
          ),
        )
        .limit(2);
  const prior = matches.length === 1 ? matches[0] : undefined;
  if (prior && (prior.date !== date || (prior.externalId && prior.externalId !== w.externalId)))
    throw new FitImportError(
      `Week ${week} already has a ${day ?? kind} workout on ${prior.date}. Saved workout kept. Review the slot before importing the ${date} workout.`,
      409,
    );
  // Recoverable contention: a competing import must not replace a different
  // external ID or retroactively inherit its RPE / notes.
  let saved;
  const action = existing ? "updated" : prior ? "merged" : "created";
  try {
    if (prior) {
      const [row] = await db
        .update(sessions)
        .set({
          ...metrics,
          completedAt: prior.completedAt ?? new Date(),
          ...(rpe ? { sessionRpe: rpe } : {}),
          ...(notes ? { notes } : {}),
          protocol: sql`COALESCE(${sessions.protocol}, ${protocol ?? "No-Gi"})`,
        })
        .where(
          and(
            eq(sessions.id, prior.id),
            eq(sessions.programId, program.id),
            eq(sessions.date, date),
            existing ? eq(sessions.externalId, w.externalId) : isNull(sessions.externalId),
          ),
        )
        .returning();
      saved = row;
    } else {
      const [row] = await db
        .insert(sessions)
        .values({
          ...metrics,
          programId: program.id,
          week,
          kind,
          day,
          completedAt: new Date(),
          sessionRpe: rpe,
          notes,
          protocol: protocol ?? "No-Gi",
        })
        .onConflictDoNothing()
        .returning();
      saved = row;
    }
  } catch (e) {
    if ((e as { cause?: { code?: string } }).cause?.code !== "23505") throw e;
  }
  if (!saved) throw new FitImportError("This workout or slot just changed. Refresh the session before trying again.", 409);
  const parts = [
    saved.kind === "mat" ? saved.protocol : `Conditioning ${saved.day}${saved.protocol ? ` (${saved.protocol.split(" · ")[0]})` : ""}`,
    `${saved.durationMin} min`,
    w.avgHr ? `avg ${w.avgHr} / max ${w.maxHr} bpm` : null,
    saved.sessionRpe ? `RPE ${Number(saved.sessionRpe)}` : "rate RPE in the app",
  ].filter(Boolean);
  return {
    sessionId: saved.id,
    programId: program.id,
    archived: false,
    kind,
    week: saved.week,
    action,
    summary: parts.join(" · "),
    workout: w,
  };
}
