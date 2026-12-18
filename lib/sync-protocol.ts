import type { Readiness } from "./program-model";

export type Slot = { programId: string; week: number; day: string };
export type SetValues = { weightKg: number | null; reps: string | null; rpe: number | null; done: boolean };
export type Finish = { sessionRpe: number | null; durationMin: number | null; notes: string | null };
export type Start = { date: string; startedAt: string; readiness: Readiness; cmjCm: number | null; bodyweight: number | null };

export type Edit =
  | { type: "start"; value: Start }
  | { type: "readiness"; value: Readiness }
  | { type: "cmjCm"; value: number | null }
  | { type: "set"; exerciseKey: string; setNumber: number; value: SetValues }
  | { type: "note" | "swap"; exerciseKey: string; value: string | null }
  | { type: "finish"; completedAt: string; value: Finish };

// Compare against the actual value the editor saw. A set is a single unit of
// conflict. Notes, substitutions, readiness and CMJ have independent versions.
export type Version = Edit["value"] | null;
export type Change = Slot & Edit & { sessionId: string; id: string; base: Version };
export type Result =
  | { id: string; status: "accepted" }
  | { id: string; status: "rejected"; reason: string }
  | { id: string; status: "conflict"; reason: string; remote: Version; existingId?: string };

export const BATCH_SIZE = 24;
export const MAX_NOTE = 2000;
export const MAX_SETS = 20;

export const sameSlot = (a: Slot, b: Slot) => a.programId === b.programId && a.week === b.week && a.day === b.day;
export const editKey = (edit: Edit) =>
  JSON.stringify([edit.type, "exerciseKey" in edit ? edit.exerciseKey : null, edit.type === "set" ? edit.setNumber : null]);
export const opKey = (op: Change) => JSON.stringify([op.programId, op.sessionId, editKey(op)]);

export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const decimal = (n: unknown, min: number, max: number, places = 1) =>
  n === null || (typeof n === "number" && Number.isFinite(n) && n >= min && n <= max && Number(n.toFixed(places)) === n);
const text = (s: unknown, max: number) => s === null || (typeof s === "string" && s.length <= max && !s.includes("\0"));
const lights = ["green", "amber", "red"];
const validTime = (s: unknown) => typeof s === "string" && Number.isFinite(Date.parse(s));

// Shared by the durable outbox and the HTTP boundary. Bad input is retained for correction.
export function problem(edit: Edit): string | null {
  switch (edit.type) {
    case "start": {
      const v = edit.value;
      if (
        !v ||
        !validTime(v.startedAt) ||
        !/^\d{4}-\d\d-\d\d$/.test(v.date) ||
        !validTime(v.date) ||
        new Date(v.date).toISOString().slice(0, 10) !== v.date ||
        !lights.includes(v.readiness) ||
        !decimal(v.cmjCm, 0, 9999) ||
        !decimal(v.bodyweight, 0.1, 9999)
      )
        return "Check start date, readiness, CMJ and bodyweight.";
      break;
    }
    case "readiness":
      if (!lights.includes(edit.value)) return "Choose a traffic light.";
      break;
    case "cmjCm":
      if (!decimal(edit.value, 0, 9999)) return "Use a positive CMJ with up to one decimal.";
      break;
    case "set": {
      const v = edit.value;
      if (!Number.isInteger(edit.setNumber) || edit.setNumber < 1 || edit.setNumber > MAX_SETS)
        return "Set number must be between 1 and 20.";
      if (
        !v ||
        typeof v.done !== "boolean" ||
        !text(v.reps, 40) ||
        !decimal(v.weightKg, -9999.99, 9999.99, 2) ||
        !decimal(v.rpe, 0, 10)
      )
        return "Check weight (2 decimals), reps (40 characters) and RPE (0–10).";
      break;
    }
    case "note":
      if (!text(edit.value, MAX_NOTE)) return "Shorten the exercise note to 2,000 characters.";
      break;
    case "swap":
      if (!text(edit.value, 80) || (edit.value !== null && !edit.value.trim())) return "Check the exercise name (1–80 characters).";
      break;
    case "finish": {
      const v = edit.value;
      if (!v || !validTime(edit.completedAt) || !decimal(v.sessionRpe, 1, 10) || !decimal(v.durationMin, 1, 1440, 0))
        return "Check session RPE (1–10) and duration (1–1440 whole minutes).";
      if (!text(v.notes, MAX_NOTE)) return "Shorten the session note to 2,000 characters.";
      break;
    }
    default:
      return "Unknown edit.";
  }
  return null;
}

export type SessionSnapshot = {
  readiness: Readiness | null;
  cmjCm: number | null;
  bodyweight: number | null;
  finish: Finish | null;
  sets: Record<string, SetValues>;
  notes: Record<string, string>;
  swaps: Record<string, string>;
};

// Combine only disjoint field edits. A shared field with two new values needs a choice.
export function mergeSet(op: Change, remote: Version): SetValues | null {
  if (
    op.type !== "set" ||
    !op.base ||
    typeof op.base !== "object" ||
    !("done" in op.base) ||
    !remote ||
    typeof remote !== "object" ||
    !("done" in remote)
  )
    return null;
  const result = { ...remote };
  let localChanges = false;
  let remoteChanges = false;
  for (const field of ["weightKg", "reps", "rpe", "done"] as const) {
    if (op.value[field] === remote[field]) continue;
    if (op.value[field] === op.base[field]) {
      remoteChanges = true;
    } else if (remote[field] === op.base[field]) {
      Object.assign(result, { [field]: op.value[field] });
      localChanges = true;
    } else return null;
  }
  return localChanges && remoteChanges ? result : null;
}
