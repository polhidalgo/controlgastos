import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { sessions } from "@/db/schema";
import { getSettings } from "./data";
import { programWeek, TIMEZONE } from "./dates";
import { FitImportError, parseFit, type StandardWorkout } from "./fit-import";
import { MAT_TYPES } from "./program-model";
import { getActiveProgram } from "./active-program";

export type ImportTarget = "mat" | "conditioning-main" | "conditioning-optional";

export type ImportOptions = {
  /** Where the workout goes: a mat session (default) or this week's conditioning. */
  target?: ImportTarget;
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
  if (target === "conditioning-main" || target === "conditioning-optional") return { target, type };
  const t = type?.trim().toLowerCase() ?? "";
  if (!t.startsWith("cond")) return { target: "mat", type };
  if (t.includes("opt")) return { target: "conditioning-optional", type: null };
  return { target: "conditioning-main", type: t.includes("alt") ? "alternative" : null };
}

export type ImportResult = {
  sessionId: string;
  kind: "mat" | "conditioning";
  week: number;
  action: "created" | "merged" | "updated";
  summary: string;
  workout: StandardWorkout;
};

const brisbaneDate = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

const matType = (t: string | null | undefined) => MAT_TYPES.find((m) => m.toLowerCase() === t?.trim().toLowerCase()) ?? null;

/** Parses a .fit file and stores it as a mat or conditioning session (merging with a hand-logged one when it matches). */
export async function importWorkout(bytes: Uint8Array, opts: ImportOptions = {}): Promise<ImportResult> {
  const [settings, program] = await Promise.all([getSettings(), getActiveProgram()]);
  const w = parseFit(bytes, settings.maxHr);
  const date = brisbaneDate(w.startedAt);
  const week = programWeek(settings.startDate, date);
  const rpe = opts.rpe != null && opts.rpe >= 1 && opts.rpe <= 10 ? String(opts.rpe) : null;
  const notes = opts.notes?.trim() || null;

  const metrics = {
    source: "zepp-fit" as const,
    externalId: w.externalId,
    device: w.device,
    startedAt: w.startedAt,
    date,
    durationMin: Math.round(w.durationSec / 60),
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

  let sessionId: string;
  let action: ImportResult["action"];
  const target = opts.target ?? "mat";

  // A workout lives in one session only: re-importing it somewhere else would duplicate its load.
  const [already] = await db.select().from(sessions).where(eq(sessions.externalId, w.externalId));
  const wanted = target === "mat" ? "mat" : `conditioning ${target === "conditioning-optional" ? "optional" : "main"}`;
  const current = already ? (already.kind === "mat" ? "mat" : `conditioning ${already.day}`) : null;
  if (current && current !== wanted) {
    throw new FitImportError(
      `This workout is already saved as a ${current} session (${already!.date}). Delete that session first to import it as ${wanted}.`,
    );
  }

  if (target === "mat") {
    const protocol = matType(opts.type);
    const byExternal = already;
    const manual = byExternal
      ? []
      : await db
          .select()
          .from(sessions)
          .where(and(eq(sessions.kind, "mat"), eq(sessions.date, date), isNull(sessions.externalId), eq(sessions.programId, program.id)));
    // Merge into the hand-logged mat session of that day, but only when it's unambiguous.
    const existing = byExternal ?? (manual.length === 1 ? manual[0] : undefined);
    const set = {
      ...metrics,
      week,
      kind: "mat" as const,
      protocol: protocol ?? existing?.protocol ?? "No-Gi",
      sessionRpe: rpe ?? existing?.sessionRpe ?? null,
      notes: notes ?? existing?.notes ?? null,
      completedAt: existing?.completedAt ?? new Date(),
    };
    if (existing) {
      await db.update(sessions).set(set).where(eq(sessions.id, existing.id));
      sessionId = existing.id;
      action = byExternal ? "updated" : "merged";
    } else {
      const [row] = await db.insert(sessions).values({ ...set, programId: program.id }).returning({ id: sessions.id });
      sessionId = row.id;
      action = "created";
    }
  } else {
    if (week < 1 || week > program.weeks) throw new Error(`That workout is outside the ${program.weeks}-week program (week ${week}).`);
    const day = target === "conditioning-optional" ? "optional" : "main";
    const plan = program.conditioningWeek(week);
    const keyword = opts.type?.trim().toLowerCase();
    // An explicit choice wins; otherwise keep what was logged by hand, else the week's plan.
    const chosen =
      keyword === "alternative" || keyword === "alt" ? plan?.alternative : keyword === "main" ? plan?.main : opts.type?.trim() || null;
    const planned = (day === "main" ? plan?.main : plan?.optional) ?? null;
    const set = {
      ...metrics,
      protocol: chosen ?? planned,
      sessionRpe: rpe,
      notes,
      completedAt: new Date(),
    };
    const [row] = await db
      .insert(sessions)
      .values({ programId: program.id, kind: "conditioning", week, day, ...set })
      .onConflictDoUpdate({
        target: [sessions.programId, sessions.kind, sessions.week, sessions.day],
        targetWhere: sql`kind IN ('strength', 'conditioning')`,
        set: {
          ...set,
          protocol: chosen ?? sql`COALESCE(${sessions.protocol}, ${planned})`,
          sessionRpe: rpe ?? sql`${sessions.sessionRpe}`,
          notes: notes ?? sql`${sessions.notes}`,
        },
      })
      .returning({ id: sessions.id, action: sql<boolean>`(xmax = 0)` });
    sessionId = row.id;
    action = row.action ? "created" : "updated";
  }

  revalidatePath("/", "layout");
  const [saved] = await db.select().from(sessions).where(eq(sessions.id, sessionId));
  const parts = [
    saved.kind === "mat" ? saved.protocol : `Conditioning ${saved.day}${saved.protocol ? ` (${saved.protocol.split(" · ")[0]})` : ""}`,
    `${saved.durationMin} min`,
    w.avgHr ? `avg ${w.avgHr} / max ${w.maxHr} bpm` : null,
    saved.sessionRpe ? `RPE ${Number(saved.sessionRpe)}` : "rate RPE in the app",
  ].filter(Boolean);
  return { sessionId, kind: saved.kind as "mat" | "conditioning", week, action, summary: parts.join(" · "), workout: w };
}
