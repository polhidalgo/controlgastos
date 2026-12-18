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
import { generateWeeklyReview } from "./review";
import { importWorkout, resolveTarget } from "./workout-import";
import { FitImportError } from "./fit-import";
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
