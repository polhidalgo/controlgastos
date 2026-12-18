// Importing and switching programs: an uploaded .xlsx becomes a draft (with its warnings), a draft becomes the
// active program from a start Monday, and the previous one is archived as finished. Sessions, reviews, notes
// and swaps stay with the program they were logged in; 1RMs and exercise history carry over by name.
import "server-only";
import { and, eq } from "drizzle-orm";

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

/** Deletes a draft (never the active or a finished program: those hold logged sessions). */
export async function deleteDraft(id: string): Promise<void> {
  await db.delete(programs).where(and(eq(programs.id, id), eq(programs.status, "draft")));
}
