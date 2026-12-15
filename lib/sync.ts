import "server-only";
import { completeSession, saveExerciseNote, saveSet, saveSwap, startStrengthSession, updateSessionMeta } from "./actions";
import type { Op } from "./offline-queue";
import { getActiveProgram } from "./active-program";
import type { ProgramModel } from "./program-model";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const READINESS = ["green", "amber", "red"];
const num = (v: unknown) => (v === null || (typeof v === "number" && Number.isFinite(v)) ? v : undefined);
const str = (v: unknown, max = 2000) => (v === null || (typeof v === "string" && v.length <= max) ? v : undefined);

/** Shape check for an op from the phone; anything odd is refused (and dropped by the client). */
function valid(raw: unknown, program: ProgramModel): raw is Op & { key: string } {
  const o = raw as Record<string, unknown>;
  if (!o || typeof o !== "object" || typeof o.key !== "string" || typeof o.sessionId !== "string" || !UUID.test(o.sessionId)) return false;
  switch (o.type) {
    case "start":
      return (
        Number.isInteger(o.week) && (o.week as number) >= 1 && (o.week as number) <= program.weeks &&
        program.codes.includes(o.day as string) && DATE.test(String(o.date)) && !Number.isNaN(Date.parse(String(o.startedAt))) &&
        READINESS.includes(o.readiness as string) && num(o.cmjCm) !== undefined && num(o.bodyweight) !== undefined
      );
    case "meta": {
      const p = o.patch as Record<string, unknown>;
      return !!p && (p.readiness === undefined || READINESS.includes(p.readiness as string)) &&
        (p.cmjCm === undefined || num(p.cmjCm) !== undefined) && (p.bodyweight === undefined || num(p.bodyweight) !== undefined);
    }
    case "set": {
      const t = o.set as Record<string, unknown>;
      return !!t && typeof t.exerciseKey === "string" && typeof t.exerciseName === "string" && Number.isInteger(t.setNumber) &&
        (t.setNumber as number) >= 1 && (t.setNumber as number) <= 20 && num(t.weightKg) !== undefined && str(t.reps, 40) !== undefined &&
        num(t.rpe) !== undefined && typeof t.done === "boolean";
    }
    case "note":
      return typeof o.exerciseKey === "string" && typeof o.note === "string" && o.note.length <= 2000;
    case "swap":
      return (
        typeof o.exerciseKey === "string" && !!program.exerciseByKey(o.exerciseKey) &&
        (o.exerciseName === null || (typeof o.exerciseName === "string" && o.exerciseName.trim().length >= 1 && o.exerciseName.length <= 80))
      );
    case "finish":
      return num(o.sessionRpe) !== undefined && num(o.durationMin) !== undefined && str(o.notes) !== undefined && !Number.isNaN(Date.parse(String(o.completedAt)));
    default:
      return false;
  }
}

/**
 * Applies queued changes in order. Every write is an upsert, so a batch can be re-sent safely.
 * Bad data (validation, constraint errors) is reported in `failed` and dropped by the phone; anything else
 * (database unreachable…) throws so the phone keeps the batch and retries.
 */
export async function applyOps(ops: unknown[]) {
  const idMap: Record<string, string> = {};
  const failed: string[] = [];
  const program = await getActiveProgram();
  for (const raw of ops) {
    if (!valid(raw, program)) {
      failed.push(String((raw as { key?: unknown })?.key ?? ""));
      continue;
    }
    const op = raw;
    const sessionId = idMap[op.sessionId] ?? op.sessionId;
    try {
      switch (op.type) {
        case "start": {
          const id = await startStrengthSession({
            id: op.sessionId, week: op.week, day: op.day, date: op.date, startedAt: op.startedAt,
            readiness: op.readiness, cmjCm: op.cmjCm, bodyweight: op.bodyweight,
          });
          if (id !== op.sessionId) idMap[op.sessionId] = id;
          break;
        }
        case "meta":
          await updateSessionMeta(sessionId, op.patch);
          break;
        case "set":
          await saveSet({ sessionId, ...op.set });
          break;
        case "note":
          await saveExerciseNote(sessionId, op.exerciseKey, op.note);
          break;
        case "swap":
          await saveSwap(sessionId, op.exerciseKey, op.exerciseName);
          break;
        case "finish":
          await completeSession(sessionId, { sessionRpe: op.sessionRpe, durationMin: op.durationMin, notes: op.notes, completedAt: op.completedAt });
          break;
      }
    } catch (e) {
      const code = String((e as { code?: unknown })?.code ?? (e as { cause?: { code?: unknown } })?.cause?.code ?? "");
      // 22xxx bad value, 23xxx constraint (e.g. the session was deleted): drop it. Anything else: retry later.
      if (/^2[23]/.test(code)) {
        console.error("sync: dropped", op.type, code);
        failed.push(op.key);
      } else throw e;
    }
  }
  return { idMap, failed };
}
