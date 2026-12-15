// Which program the app runs. Program #1 is built in (definition NULL → lib/program-format/current.ts);
// imported programs store their definition. One is active at a time.
import "server-only";
import { cache } from "react";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { programs } from "@/db/schema";
import { ProgramModel } from "./program-model";
import { currentProgramDefinition } from "./program-format/current";

export const BUILT_IN_PROGRAM_ID = "00000000-0000-0000-0000-000000000001";

type Row = typeof programs.$inferSelect;
const modelOf = (row: Row) => new ProgramModel(row.id, row.definition ?? currentProgramDefinition(), row.startDate ?? "2026-12-14", row.status);

/** The active program (per request). Falls back to the built-in one if none is active. */
export const getActiveProgram = cache(async (): Promise<ProgramModel> => {
  const [row] = await db.select().from(programs).where(eq(programs.status, "active")).limit(1);
  if (row) return modelOf(row);
  return new ProgramModel(BUILT_IN_PROGRAM_ID, currentProgramDefinition(), "2026-12-14", "active");
});

export const getProgram = cache(async (id: string): Promise<ProgramModel | null> => {
  const [row] = await db.select().from(programs).where(eq(programs.id, id)).limit(1);
  return row ? modelOf(row) : null;
});

/** Every program, active first, then newest. */
export async function listPrograms() {
  const rows = await db.select().from(programs).orderBy(asc(programs.status), desc(programs.createdAt));
  const rank = { active: 0, draft: 1, finished: 2 } as const;
  return rows.sort((a, b) => rank[a.status] - rank[b.status]);
}

/** Program models by id (to name the planned exercise of swaps made in older programs). */
export async function programModels(ids: string[]): Promise<Map<string, ProgramModel>> {
  const out = new Map<string, ProgramModel>();
  for (const id of [...new Set(ids)]) {
    const p = await getProgram(id);
    if (p) out.set(id, p);
  }
  return out;
}
