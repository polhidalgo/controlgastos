"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { db } from "@/db";
import { oneRms, programs, sessions, settings } from "@/db/schema";
import { deleteIfUnchanged } from "./sync";
import type { SessionSnapshot, Slot } from "./sync-protocol";
import { getActiveProgram } from "./active-program";
import { programWeek, todayISO } from "./dates";
import { AUTH_COOKIE, authToken, safeNext } from "./auth";
import { generateWeeklyReview, previewWeeklyReview, ReviewError } from "./review";
import { importWorkout, resolveTarget } from "./workout-import";
import { FitImportError } from "./fit-import";
import { getSettings, reviewPreferences } from "./data";
import { deleteDraft } from "./program-admin";
import { activateProgram, cancelStart } from "./program-switch";
import { isMonday, isValidDay } from "./dates";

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

// Delete online only, after the outbox drains. A stale page cannot delete another block's session.
export async function deleteStrengthSession(id: string, slot: Slot, snapshot: SessionSnapshot) {
  const deleted = await deleteIfUnchanged(slot, id, snapshot);
  if (deleted) revalidatePath("/", "layout");
  return deleted;
}

export async function deleteSession(sessionId: string, redirectTo = "/") {
  await db.delete(sessions).where(and(eq(sessions.id, sessionId), ne(sessions.kind, "strength")));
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
  const back = `/conditioning/${week}?error=1`;
  if (
    formData.get("programId") !== program.id ||
    !program.conditioningWeek(week) ||
    !isValidDay(values.date) ||
    programWeek(program.startDate, values.date) !== week
  )
    redirect(back);
  const id = strOrNull(formData.get("id"));
  const saved = id
    ? await db
        .update(sessions)
        .set(values)
        .where(
          and(
            eq(sessions.id, id),
            eq(sessions.programId, program.id),
            eq(sessions.kind, "conditioning"),
            eq(sessions.week, week),
            eq(sessions.day, day),
            sql`external_id IS NOT DISTINCT FROM ${strOrNull(formData.get("externalId"))} AND (external_id IS NULL OR date=${values.date})`,
          ),
        )
        .returning({ id: sessions.id })
    : await db
        .insert(sessions)
        .values({ programId: program.id, kind: "conditioning", week, day, ...values })
        .onConflictDoNothing()
        .returning({ id: sessions.id });
  if (!saved.length) redirect(back);
  revalidatePath("/", "layout");
  redirect(`/conditioning/${week}?saved=${day}`);
}

export async function saveMatSession(formData: FormData) {
  const program = await getActiveProgram();
  const date = strOrNull(formData.get("date")) ?? todayISO();
  const id = strOrNull(formData.get("id"));
  const week = programWeek(program.startDate, date);
  if (formData.get("programId") !== program.id || !isValidDay(date) || week < 1 || week > program.weeks) redirect("/mat?error=1");
  const values = {
    date,
    week,
    status: "completed" as const,
    completedAt: new Date(),
    protocol: strOrNull(formData.get("protocol")),
    durationMin: numOrNull(formData.get("durationMin")),
    sessionRpe: strOrNull(formData.get("sessionRpe")),
    notes: strOrNull(formData.get("notes")),
  };
  if (id) {
    const result = await db
      .update(sessions)
      .set(values)
      .where(
        and(
          eq(sessions.id, id),
          eq(sessions.kind, "mat"),
          eq(sessions.programId, program.id),
          sql`external_id IS NOT DISTINCT FROM ${strOrNull(formData.get("externalId"))} AND (external_id IS NULL OR date=${date})`,
        ),
      )
      .returning({ id: sessions.id });
    if (!result.length) redirect("/mat?error=1");
  } else await db.insert(sessions).values({ programId: program.id, kind: "mat", ...values });
  revalidatePath("/", "layout");
  redirect("/?saved=mat");
}

// ─── Zepp .fit import ─────────────────────────────────────────────────────────

export async function importWorkoutAction(_prev: { error?: string } | undefined, formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof Blob) || file.size === 0) return { error: "Choose the .fit file you exported from Zepp." };
  let url: string;
  try {
    const { target, type } = resolveTarget(strOrNull(formData.get("target")), strOrNull(formData.get("type")));
    const result = await importWorkout(new Uint8Array(await file.arrayBuffer()), {
      target,
      programId: String(formData.get("programId") ?? ""),
      type,
      rpe: numOrNull(formData.get("rpe")),
      notes: strOrNull(formData.get("notes")),
    });
    if (!result.archived) revalidatePath("/", "layout");
    url = result.archived
      ? `/programs/${result.programId}`
      : result.kind === "mat"
        ? `/mat?id=${result.sessionId}&imported=${result.action}`
        : `/conditioning/${result.week}?saved=${target.endsWith("optional") ? "optional" : "main"}`;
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
  await db
    .update(sessions)
    .set({ sessionRpe: String(rpe) })
    .where(eq(sessions.id, sessionId));
  revalidatePath("/", "layout");
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export async function saveSettings(formData: FormData) {
  const [current, program] = await Promise.all([getSettings(), getActiveProgram()]);
  const startDate = strOrNull(formData.get("startDate"));
  if (!startDate || !isMonday(startDate) || formData.get("programId") !== program.id) redirect("/settings?error=date");
  if (startDate !== program.startDate) {
    const [history] = await db
      .execute(
        sql`SELECT 1 FROM sessions WHERE program_id=${program.id} UNION ALL SELECT 1 FROM weekly_reviews WHERE program_id=${program.id} LIMIT 1`,
      )
      .then((r) => r.rows);
    if (history) redirect("/settings?error=history");
  }
  // A 1RM field shows the 1RM in force. Leaving it as shown keeps it auto-raising from your sets; typing a
  // different number makes that the new base and drops older sets (a reset after a wrong entry or a swap).
  const now = new Date();
  const writes = [];
  for (const { key } of program.lifts) {
    const typed = numOrNull(formData.get(key));
    const shown = current.oneRms[key] ?? null;
    if (typed === shown || (typed != null && shown != null && Math.abs(typed - shown) < 0.05)) continue;
    const v = { manual: typed == null ? null : String(typed), since: now };
    writes.push(
      db
        .insert(oneRms)
        .values({ key, ...v })
        .onConflictDoUpdate({ target: oneRms.key, set: v }),
    );
  }
  if (startDate !== program.startDate)
    writes.push(
      db
        .update(programs)
        .set({ startDate })
        .where(and(eq(programs.id, program.id), eq(programs.status, "active"))),
    );
  const values = {
    startDate: startDate ?? program.startDate,
    bodyweight: strOrNull(formData.get("bodyweight")),
    maxHr: numOrNull(formData.get("maxHr")),
    updatedAt: new Date(),
  };
  await db.batch([
    db.execute(sql`SELECT id FROM settings WHERE id=1 FOR UPDATE`),
    ...writes,
    db
      .insert(settings)
      .values({ id: 1, ...values })
      .onConflictDoUpdate({ target: settings.id, set: values }),
  ]);
  revalidatePath("/", "layout");
  redirect("/settings?saved=1");
}

// ─── Weekly review ────────────────────────────────────────────────────────────

export async function changeReviewSchedule(form: FormData) {
  const prefs = await reviewPreferences();
  if (!prefs.available || !prefs.allowed) return;
  await db.execute(sql`UPDATE review_preferences SET scheduled=${form.get("scheduled") === "on"} WHERE id=1`);
  revalidatePath("/review");
}

function reviewFailure(err: unknown) {
  return {
    ok: false as const,
    error: err instanceof ReviewError ? err.message : "Review unavailable. Check the provider configuration or try again later.",
  };
}

export async function previewReview(week: number, programId: string, includeNotes: boolean) {
  try {
    return { ok: true as const, ...(await previewWeeklyReview(week, programId, includeNotes)) };
  } catch (err) {
    return reviewFailure(err);
  }
}

export async function runReviewNow(week: number, programId: string, includeNotes: boolean, digest: string) {
  try {
    await generateWeeklyReview(week, { source: "manual", programId, includeNotes, digest });
    revalidatePath("/review");
    return { ok: true as const };
  } catch (err) {
    return reviewFailure(err);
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
  await getActiveProgram();
  let outcome: string;
  try {
    outcome = await activateProgram(id, startDate, String(formData.get("activeId") ?? ""));
  } catch (err) {
    console.error("[programs] activate", err);
    redirect(`/programs/${id}?error=${encodeURIComponent(err instanceof Error ? err.message : "Couldn't activate it.")}`);
  }
  revalidatePath("/", "layout");
  redirect(`/programs?${outcome}=1`);
}

export async function deleteDraftProgram(id: string) {
  await deleteDraft(id);
  revalidatePath("/programs");
  redirect("/programs?deleted=1");
}

export async function cancelProgramStart(id: string) {
  await cancelStart(id);
  revalidatePath("/", "layout");
  redirect("/programs");
}
