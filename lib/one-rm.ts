// 1RMs that only go up: each lift's 1RM is the higher of the number you typed in Settings and the best
// estimate from your logged sets. A weaker day never lowers it; typing a new number resets it (older sets stop
// counting). Pure functions — used by the server (loads, Settings, Progress, review) and the session logger.
import type { LiftDef } from "./program-format/definition";

export type LiftKind = "strength" | "weightlifting" | "bodyweight";
/** A lift the app tracks a 1RM for (the program's Lifts sheet). */
export type LiftConfig = Pick<LiftDef, "key" | "name" | "short" | "unit" | "kind" | "exercises">;

/** The lift whose 1RM an exercise's sets raise, if any. */
export const liftForName = (lifts: LiftConfig[], exerciseName: string): LiftConfig | null =>
  lifts.find((l) => l.exercises.includes(exerciseName)) ?? null;

/** Reps of one set, per side: "3" → 3, "8/side" → 8, "8–10" → 8, "1+1+1" (complex) → 1, "30 s" → null. */
export function repsPerSet(reps: string | null | undefined): number | null {
  if (!reps) return null;
  const r = reps.trim().toLowerCase();
  const complex = r.match(/^(\d+)(\s*\+\s*\d+)+$/);
  if (complex) return Math.max(...r.split("+").map((x) => Number(x.trim())));
  const m = r.match(/^(\d+)(?:\s*[–-]\s*\d+)?\s*(?:\/\s*(?:side|leg|hand|arm)|reps?|rm)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 ? n : null;
}

const epley = (load: number, reps: number) => (reps <= 1 ? load : load * (1 + reps / 30));
/** Max load for `reps` reps from a 1RM (inverse Epley). */
export const floorHalf = (n: number) => Math.floor(n * 2) / 2;

export type SetLike = { weightKg: number | null; reps: string | null; rpe: number | null };

/**
 * Estimated 1RM from one set, in the lift's unit (kg, kg added for pull-ups, kg per hand for Bulgarians).
 * Strength: Epley on reps + reps in reserve (10 − RPE, at most 3; no RPE counts as a max effort).
 * Weightlifting: reps only (RPE there is about speed, not failure), complexes count as singles.
 * Pull-ups: the same on bodyweight + added load, minus bodyweight.
 */
export function setE1rm(lift: Pick<LiftConfig, "kind">, set: SetLike, bodyweight: number | null): number | null {
  return estimateE1rm(lift.kind, set, bodyweight);
}

/** The same estimate for any exercise, given how it's loaded. */
export function estimateE1rm(kind: LiftKind, set: SetLike, bodyweight: number | null): number | null {
  const reps = repsPerSet(set.reps);
  if (!reps) return null;
  if (kind === "weightlifting") {
    if (!set.weightKg || set.weightKg <= 0 || reps > 5) return null;
    return set.weightKg * (1 + (reps - 1) / 30);
  }
  const rir = set.rpe == null ? 0 : Math.min(3, Math.max(0, 10 - set.rpe));
  const effective = reps + rir;
  if (effective > 12) return null;
  if (kind === "bodyweight") {
    if (!bodyweight) return null;
    const added = set.weightKg ?? 0;
    return epley(bodyweight + added, effective) - bodyweight;
  }
  if (!set.weightKg || set.weightKg <= 0) return null;
  return epley(set.weightKg, effective);
}

export type OneRmSetRow = SetLike & {
  exerciseName: string;
  done: boolean;
  sessionId: string;
  programId: string;
  week: number;
  day: string | null;
  date: string;
  /** Bodyweight logged on that session (falls back to the Settings bodyweight). */
  bodyweight: number | null;
  updatedAt: string;
};

export type OneRmSource = { week: number; day: string | null; date: string; exerciseName: string; weightKg: number | null; reps: string | null; rpe: number | null };

export type OneRmInfo = {
  /** The 1RM in force: max(typed, best estimate). */
  value: number | null;
  /** What you typed in Settings. */
  manual: number | null;
  /** Best estimate from sets logged after the last reset, with the set it came from. */
  auto: (OneRmSource & { value: number }) | null;
  source: "manual" | "auto" | null;
};

/**
 * The 1RMs in force. `since[key]` is when you last typed that 1RM: sets saved before it don't count
 * (that's how you reset a 1RM that a bad entry pushed up).
 */
export function computeOneRms(
  lifts: LiftConfig[],
  manual: Partial<Record<string, number | null>>,
  since: Partial<Record<string, string>>,
  sets: OneRmSetRow[],
  fallbackBodyweight: number | null,
): Record<string, OneRmInfo> {
  const byName = new Map(lifts.flatMap((l) => l.exercises.map((n) => [n, l] as const)));
  const best = new Map<string, OneRmSource & { value: number }>();
  for (const s of sets) {
    if (!s.done) continue;
    const lift = byName.get(s.exerciseName);
    if (!lift) continue;
    const cut = since[lift.key];
    if (cut && new Date(s.updatedAt).getTime() <= new Date(cut).getTime()) continue;
    const est = setE1rm(lift, s, s.bodyweight ?? fallbackBodyweight);
    if (est == null) continue;
    const value = floorHalf(est);
    const cur = best.get(lift.key);
    if (!cur || value > cur.value) {
      best.set(lift.key, { value, week: s.week, day: s.day, date: s.date, exerciseName: s.exerciseName, weightKg: s.weightKg, reps: s.reps, rpe: s.rpe });
    }
  }
  const out: Record<string, OneRmInfo> = {};
  for (const { key } of lifts) {
    const m = manual[key] ?? null;
    const auto = best.get(key) ?? null;
    const useAuto = auto != null && (m == null || auto.value > m);
    out[key] = { value: useAuto ? auto!.value : m, manual: m, auto, source: useAuto ? "auto" : m != null ? "manual" : null };
  }
  return out;
}

export const sourceText = (s: OneRmSource) =>
  `W${s.week}${s.day ?? ""} ${s.exerciseName}: ${s.weightKg != null ? `${s.weightKg} kg × ` : ""}${s.reps ?? "?"}${s.rpe != null ? ` @ RPE ${s.rpe}` : ""}`;

export const fmtOneRm = (unit: string, v: number | null) => {
  if (v == null) return "–";
  return unit === "+kg" ? `+${v} kg` : unit === "kg/hand" ? `${v} kg/hand` : `${v} kg`;
};
