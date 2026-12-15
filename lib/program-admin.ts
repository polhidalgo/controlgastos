// Importing and switching programs: an uploaded .xlsx becomes a draft (with its warnings), a draft becomes the
// active program from a start Monday, and the previous one is archived as finished. Sessions, reviews, notes
// and swaps stay with the program they were logged in; 1RMs and exercise history carry over by name.
import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { parseISO } from "date-fns";
import { db } from "@/db";
import { programs } from "@/db/schema";
import { parseProgramWorkbook } from "./program-format/xlsx-read";
import type { Issue } from "./program-format/definition";

export const MAX_PROGRAM_FILE_BYTES = 4 * 1024 * 1024;

export type ImportResult = { ok: true; id: string; warnings: Issue[] } | { ok: false; issues: Issue[] };

/** Reads an uploaded program file. Valid → saved as a draft; with errors → nothing saved, the errors returned. */
export async function importProgramFile(buffer: Uint8Array, fileName: string): Promise<ImportResult> {
  if (buffer.byteLength > MAX_PROGRAM_FILE_BYTES) {
    return { ok: false, issues: [{ level: "error", sheet: "File", message: "The file is larger than 4 MB." }] };
  }
  const { program, issues } = await parseProgramWorkbook(buffer);
  if (!program) return { ok: false, issues };
  const warnings = issues.filter((i) => i.level === "warning");
  const [row] = await db
    .insert(programs)
    .values({ name: program.name, status: "draft", definition: program, sourceName: fileName.slice(0, 200), issues: warnings })
    .returning({ id: programs.id });
  return { ok: true, id: row.id, warnings };
}

export const isMonday = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && parseISO(iso).getDay() === 1;

/**
 * Makes a draft the active program from `startDate` (a Monday). The active one becomes "finished".
 * Both changes go in one transaction where the driver allows it (Neon HTTP batch), so there is never
 * a moment with two active programs (a unique index forbids it) or a half-done switch.
 */
export async function activateProgram(id: string, startDate: string): Promise<void> {
  if (!isMonday(startDate)) throw new Error("The start date must be a Monday.");
  const [draft] = await db.select({ id: programs.id, status: programs.status }).from(programs).where(eq(programs.id, id));
  if (!draft) throw new Error("Program not found.");
  if (draft.status !== "draft") throw new Error("Only a draft can be activated.");
  const now = new Date();
  const finishOld = db
    .update(programs)
    .set({ status: "finished", finishedAt: now })
    .where(and(eq(programs.status, "active"), ne(programs.id, id)));
  const startNew = db
    .update(programs)
    .set({ status: "active", startDate, activatedAt: now, finishedAt: null })
    .where(and(eq(programs.id, id), eq(programs.status, "draft")));
  const batch = (db as unknown as { batch?: (q: unknown[]) => Promise<unknown> }).batch;
  if (typeof batch === "function") await batch.call(db, [finishOld, startNew]);
  else {
    await finishOld;
    await startNew;
  }
}

/** Deletes a draft (never the active or a finished program: those hold logged sessions). */
export async function deleteDraft(id: string): Promise<void> {
  await db.delete(programs).where(and(eq(programs.id, id), eq(programs.status, "draft")));
}
