import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { todayISO, isMonday } from "./dates";

// Draft + start_date means scheduled. Serialize administrative transitions
// on the singleton settings row. Each batch is one Neon transaction.
const lock = () => db.execute(sql`SELECT id FROM settings WHERE id=1 FOR UPDATE`);

export async function activateProgram(id: string, startDate: string, currentId: string, today = todayISO()) {
  if (!isMonday(startDate)) throw new Error("Pick a Monday as week 1.");
  if (startDate > today) {
    const [, saved] = await db.batch([
      lock(),
      db.execute(sql`
      UPDATE programs SET start_date=${startDate} WHERE id=${id} AND status='draft'
        AND EXISTS (SELECT 1 FROM programs WHERE id=${currentId} AND status='active')
        AND NOT EXISTS (SELECT 1 FROM programs WHERE status='draft' AND start_date IS NOT NULL AND id<>${id})
      RETURNING id`),
    ]);
    if (!saved.rows.length) throw new Error("Program changed or another start is scheduled. Check Programs first.");
    return "scheduled";
  }
  const ok = await switchNow(id, startDate, currentId, false);
  if (!ok) throw new Error("The program changed. Reload and check the active program.");
  return "activated";
}

export async function switchNow(id: string, startDate: string, currentId: string, scheduled: boolean) {
  const guard = scheduled ? sql`AND start_date = ${startDate}` : sql``;
  const [, , , activated] = await db.batch([
    lock(),
    db.execute(sql`SELECT id FROM programs WHERE id IN (${id},${currentId}) ORDER BY id FOR UPDATE`),
    db.execute(sql`UPDATE programs SET status='finished', finished_at=now()
      WHERE status='active' AND id=${currentId}
      AND EXISTS (SELECT 1 FROM programs WHERE id=${id} AND status='draft' ${guard})
      AND NOT EXISTS (SELECT 1 FROM programs WHERE status='draft' AND start_date IS NOT NULL AND id<>${id})`),
    db.execute(sql`UPDATE programs SET status='active',start_date=${startDate},activated_at=now(),finished_at=NULL
      WHERE id=${id} AND status='draft' ${guard}
      AND NOT EXISTS (SELECT 1 FROM programs WHERE status='active') RETURNING id`),
  ]);
  return activated.rows.length === 1;
}

export async function cancelStart(id: string) {
  await db.batch([lock(), db.execute(sql`UPDATE programs SET start_date=NULL WHERE id=${id} AND status='draft'`)]);
}
