"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/db";
import { exerciseNotes, exerciseSwaps, oneRms, programs, sessions, setLogs, settings } from "@/db/schema";
import { getActiveProgram, getProgram } from "./active-program";
import { programWeek, todayISO } from "./dates";
import { AUTH_COOKIE, authToken, safeNext } from "./auth";
import { generateWeeklyReview } from "./review";
import { importWorkout, resolveTarget } from "./workout-import";
import { FitImportError } from "./fit-import";
import type { Readiness } from "./program-model";
import { getSettings } from "./data";
import { activateProgram, deleteDraft, isMonday } from "./program-admin";

const numOrNull = (v: FormDataEntryValue | number | string | null | undefined) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const strOrNull = (v: FormDataEntryValue | string | null | undefined) => {
  const s = v == null ? "" : String(v).trim();
  return s === "" ? null : s;
};

// ─── Strength sessions ────────────────────────────────────────────────────────

export async function startStrengthSession(input: {
  week: number;
  day: string;
  readiness: Readiness;
  cmjCm?: number | null;
  bodyweight?: number | null;
  /** Offline start: the phone picks the id, the date and the start time. */
  id?: string;
  date?: string;
  startedAt?: string;
}): Promise<string> {
  const program = await getActiveProgram();
  if (!Number.isInteger(input.week) || input.week < 1 || input.week > program.weeks || !program.codes.includes(input.day)) {
    throw Object.assign(new Error(`No session ${input.day} in week ${input.week} of ${program.name}`), { code: "22023" });
  }
  const values = {
    readiness: input.readiness,
    cmjCm: input.cmjCm != null ? String(input.cmjCm) : null,
    bodyweight: input.bodyweight != null ? String(input.bodyweight) : null,
  };
  const [row] = await db
    .insert(sessions)
    .values({
      ...(input.id ? { id: input.id } : {}),
      ...(input.startedAt ? { createdAt: new Date(input.startedAt) } : {}),
      programId: program.id,
      kind: "strength",
      week: input.week,
      day: input.day,
      date: input.date ?? todayISO(),
      ...values,
    })
    .onConflictDoUpdate({
      target: [sessions.programId, sessions.kind, sessions.week, sessions.day],
      targetWhere: sql`kind IN ('strength', 'conditioning')`,
      set: values,
    })
    .returning({ id: sessions.id });
  revalidatePath("/");
  return row.id;
}

export async function updateSessionMeta(
  sessionId: string,
  patch: { readiness?: Readiness; cmjCm?: number | null; bodyweight?: number | null },
) {
  const set: Partial<typeof sessions.$inferInsert> = {};
  if (patch.readiness) set.readiness = patch.readiness;
  if (patch.cmjCm !== undefined) set.cmjCm = patch.cmjCm == null ? null : String(patch.cmjCm);
  if (patch.bodyweight !== undefined) set.bodyweight = patch.bodyweight == null ? null : String(patch.bodyweight);
  if (Object.keys(set).length) await db.update(sessions).set(set).where(eq(sessions.id, sessionId));
}

export async function saveSet(input: {
  sessionId: string;
  exerciseKey: string;
  exerciseName: string;
  setNumber: number;
  weightKg: number | null;
  reps: string | null;
  rpe: number | null;
  done: boolean;
}) {
  const values = {
    weightKg: input.weightKg == null ? null : String(input.weightKg),
    reps: input.reps,
    rpe: input.rpe == null ? null : String(input.rpe),
    done: input.done,
    updatedAt: new Date(),
  };
  await db
    .insert(setLogs)
    .values({ sessionId: input.sessionId, exerciseKey: input.exerciseKey, setNumber: input.setNumber, ...values, exerciseName: input.exerciseName })
    // The phone always sends the exercise really done (after a ⇄ Swap), so the name follows the latest save.
    .onConflictDoUpdate({ target: [setLogs.sessionId, setLogs.exerciseKey, setLogs.setNumber], set: { ...values, exerciseName: input.exerciseName } });
}

/**
 * ⇄ Swap: record what was really done in a planned slot (null, or the planned name, undoes it) and rename the
 * slot's sets, so history, 1RMs, charts and the review follow the real exercise.
 */
export async function saveSwap(sessionId: string, exerciseKey: string, exerciseName: string | null) {
  const [sess] = await db.select({ programId: sessions.programId }).from(sessions).where(eq(sessions.id, sessionId));
  const program = sess ? await getProgram(sess.programId) : null;
  const planned = program?.exerciseByKey(exerciseKey)?.name;
  if (!planned) return;
  const real = exerciseName?.trim().replace(/\s+/g, " ") || null;
  const slot = and(eq(setLogs.sessionId, sessionId), eq(setLogs.exerciseKey, exerciseKey));
  if (!real || real === planned) {
    await db.delete(exerciseSwaps).where(and(eq(exerciseSwaps.sessionId, sessionId), eq(exerciseSwaps.exerciseKey, exerciseKey)));
    await db.update(setLogs).set({ exerciseName: planned }).where(slot);
    return;
  }
  await db
    .insert(exerciseSwaps)
    .values({ sessionId, exerciseKey, exerciseName: real, updatedAt: new Date() })
    .onConflictDoUpdate({ target: [exerciseSwaps.sessionId, exerciseSwaps.exerciseKey], set: { exerciseName: real, updatedAt: new Date() } });
  await db.update(setLogs).set({ exerciseName: real }).where(slot);
}

export async function saveExerciseNote(sessionId: string, exerciseKey: string, note: string) {
  const text = note.trim();
  if (!text) {
    await db.delete(exerciseNotes).where(and(eq(exerciseNotes.sessionId, sessionId), eq(exerciseNotes.exerciseKey, exerciseKey)));
    return;
  }
  await db
    .insert(exerciseNotes)
    .values({ sessionId, exerciseKey, note: text })
    .onConflictDoUpdate({ target: [exerciseNotes.sessionId, exerciseNotes.exerciseKey], set: { note: text } });
}

export async function completeSession(
  sessionId: string,
  input: { sessionRpe: number | null; durationMin: number | null; notes: string | null; completedAt?: string },
) {
  await db
    .update(sessions)
    .set({
      status: "completed",
      completedAt: input.completedAt ? new Date(input.completedAt) : new Date(),
      sessionRpe: input.sessionRpe == null ? null : String(input.sessionRpe),
      durationMin: input.durationMin,
      notes: input.notes?.trim() || null,
    })
    .where(eq(sessions.id, sessionId));
  revalidatePath("/", "layout");
}

export async function deleteSession(sessionId: string, redirectTo = "/") {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
  revalidatePath("/", "layout");
  redirect(redirectTo);
}

// ─── Conditioning & mat ───────────────────────────────────────────────────────

export async function saveConditioning(formData: FormData) {
  const week = Number(formData.get("week"));
  const day = formData.get("day") === "optional" ? "optional" : "main";
  const values = {
    date: strOrNull(formData.get("date")) ?? todayISO(),
    status: "completed" as const,
    completedAt: new Date(),
    protocol: strOrNull(formData.get("protocol")),
    durationMin: numOrNull(formData.get("durationMin")),
    avgHr: numOrNull(formData.get("avgHr")),
    maxHr: numOrNull(formData.get("maxHr")),
    sessionRpe: strOrNull(formData.get("sessionRpe")),
    notes: strOrNull(formData.get("notes")),
  };
  const program = await getActiveProgram();
  await db
    .insert(sessions)
    .values({ programId: program.id, kind: "conditioning", week, day, ...values })
    .onConflictDoUpdate({
      target: [sessions.programId, sessions.kind, sessions.week, sessions.day],
      targetWhere: sql`kind IN ('strength', 'conditioning')`,
      set: values,
    });
  revalidatePath("/", "layout");
  redirect(`/conditioning/${week}?saved=${day}`);
}

export async function saveMatSession(formData: FormData) {
  const startDate = String(formData.get("startDate"));
  const date = strOrNull(formData.get("date")) ?? todayISO();
  const id = strOrNull(formData.get("id"));
  const values = {
    date,
    week: programWeek(startDate, date),
    status: "completed" as const,
    completedAt: new Date(),
    protocol: strOrNull(formData.get("protocol")),
    durationMin: numOrNull(formData.get("durationMin")),
    sessionRpe: strOrNull(formData.get("sessionRpe")),
    notes: strOrNull(formData.get("notes")),
  };
  if (id) await db.update(sessions).set(values).where(eq(sessions.id, id));
  else await db.insert(sessions).values({ programId: (await getActiveProgram()).id, kind: "mat", ...values });
  revalidatePath("/", "layout");
  redirect("/?saved=mat");
}

// ─── Zepp .fit import ─────────────────────────────────────────────────────────

export async function importWorkoutAction(_prev: { error?: string } | undefined, formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof Blob) || file.size === 0) return { error: "Choose the .fit file you exported from Zepp." };
  const { target, type } = resolveTarget(strOrNull(formData.get("target")), strOrNull(formData.get("type")));
  let url: string;
  try {
    const result = await importWorkout(new Uint8Array(await file.arrayBuffer()), {
      target,
      type,
      rpe: numOrNull(formData.get("rpe")),
      notes: strOrNull(formData.get("notes")),
    });
    url = result.kind === "mat" ? `/mat?id=${result.sessionId}&imported=${result.action}` : `/conditioning/${result.week}?saved=${target.endsWith("optional") ? "optional" : "main"}`;
  } catch (err) {
    if (err instanceof FitImportError) return { error: err.message };
    console.error("[import] failed:", err);
    return { error: "The import failed on the server. Try again in a minute." };
  }
  redirect(url);
}

/** One-tap RPE for an imported session (Today card). */
export async function rateSession(sessionId: string, rpe: number) {
  if (rpe < 1 || rpe > 10) return;
  await db.update(sessions).set({ sessionRpe: String(rpe) }).where(eq(sessions.id, sessionId));
  revalidatePath("/", "layout");
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export async function saveSettings(formData: FormData) {
  const [current, program] = await Promise.all([getSettings(), getActiveProgram()]);
  // A 1RM field shows the 1RM in force. Leaving it as shown keeps it auto-raising from your sets; typing a
  // different number makes that the new base and drops older sets (a reset after a wrong entry or a swap).
  const now = new Date();
  for (const { key } of program.lifts) {
    const typed = numOrNull(formData.get(key));
    const shown = current.oneRms[key] ?? null;
    if (typed === shown || (typed != null && shown != null && Math.abs(typed - shown) < 0.05)) continue;
    const v = { manual: typed == null ? null : String(typed), since: now };
    await db.insert(oneRms).values({ key, ...v }).onConflictDoUpdate({ target: oneRms.key, set: v });
  }
  const startDate = strOrNull(formData.get("startDate"));
  if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) await db.update(programs).set({ startDate }).where(eq(programs.id, program.id));
  const values = {
    startDate: startDate ?? program.startDate,
    bodyweight: strOrNull(formData.get("bodyweight")),
    maxHr: numOrNull(formData.get("maxHr")),
    updatedAt: new Date(),
  };
  await db.insert(settings).values({ id: 1, ...values }).onConflictDoUpdate({ target: settings.id, set: values });
  revalidatePath("/", "layout");
  redirect("/settings?saved=1");
}

// ─── Weekly review ────────────────────────────────────────────────────────────

export async function runReviewNow(week: number): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await generateWeeklyReview(week, "manual");
    revalidatePath("/review");
    return { ok: true };
  } catch (err) {
    console.error("[review]", err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

// ─── Login ────────────────────────────────────────────────────────────────────

export async function login(_prev: { error?: string } | undefined, formData: FormData) {
  const passcode = String(formData.get("passcode") ?? "").trim();
  const expected = process.env.APP_PASSCODE;
  if (!expected || passcode !== expected) return { error: "Wrong passcode" };
  (await cookies()).set(AUTH_COOKIE, await authToken(expected), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect(safeNext(String(formData.get("next") ?? "")));
}

// ─── Programs ─────────────────────────────────────────────────────────────────

/** Activate a draft from its start Monday; the program in use is archived as finished. */
export async function activateProgramForm(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const startDate = String(formData.get("startDate") ?? "");
  if (!isMonday(startDate)) redirect(`/programs/${id}?error=${encodeURIComponent("Pick a Monday as week 1.")}`);
  try {
    await activateProgram(id, startDate);
  } catch (err) {
    console.error("[programs] activate", err);
    redirect(`/programs/${id}?error=${encodeURIComponent(err instanceof Error ? err.message : "Couldn't activate it.")}`);
  }
  revalidatePath("/", "layout");
  redirect("/programs?activated=1");
}

export async function deleteDraftProgram(id: string) {
  await deleteDraft(id);
  revalidatePath("/programs");
  redirect("/programs?deleted=1");
}
