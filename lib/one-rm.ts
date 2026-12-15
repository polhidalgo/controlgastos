// 1RMs that only go up: each lift's 1RM is the higher of the number you typed in Settings and the best
// estimate from your logged sets. A weaker day never lowers it; typing a new number resets it (older sets stop
// counting). Pure functions — used by the server (loads, Settings, Progress, review) and the session logger.
import type { OneRmKey } from "./program";

export type LiftKind = "strength" | "weightlifting" | "bodyweight";

export const ONE_RM_LIFTS: Record<
  OneRmKey,
  { label: string; short: string; unit: "kg" | "+kg" | "kg/hand"; kind: LiftKind; exercises: string[] }
> = {
  squat: { label: "Back squat", short: "squat", unit: "kg", kind: "strength", exercises: ["Back Squat", "Back Squat w/2 second Pause at bottom"] },
  deadlift: { label: "Deadlift", short: "deadlift", unit: "kg", kind: "strength", exercises: ["Barbell Deadlift"] },
  bench: { label: "Bench press", short: "bench", unit: "kg", kind: "strength", exercises: ["Barbell Bench", "Bench Press w/2 second pause"] },
  hangSnatch: {
    label: "Hang power snatch",
    short: "hang power snatch",
    unit: "kg",
    kind: "weightlifting",
    exercises: ["High Pull + Hang Snatch + Overhead Squat (complex)", "Hang Power Snatch", "Hang Power Snatch + Hang Snatch (complex)"],
  },
  hangClean: { label: "Hang power clean", short: "hang power clean", unit: "kg", kind: "weightlifting", exercises: ["Hang Power Clean"] },
  powerClean: { label: "Power clean (floor)", short: "power clean", unit: "kg", kind: "weightlifting", exercises: ["Power Clean (from the floor)"] },
  pullUp: {
    label: "Weighted pull-up",
    short: "weighted pull-up",
    unit: "+kg",
    kind: "bodyweight",
    exercises: ["Weighted Pull Ups", "Pull Up - neutral/weighted", "Chest To Bar Pull Up"],
  },
  bss: { label: "Bulgarian split squat", short: "Bulgarian split squat", unit: "kg/hand", kind: "strength", exercises: ["Bulgarian Split Squat"] },
};

export const ONE_RM_KEYS = Object.keys(ONE_RM_LIFTS) as OneRmKey[];
export const ONE_RM_EXERCISES = ONE_RM_KEYS.flatMap((k) => ONE_RM_LIFTS[k].exercises);

const KEY_BY_EXERCISE = new Map(ONE_RM_KEYS.flatMap((k) => ONE_RM_LIFTS[k].exercises.map((name) => [name, k] as const)));
export const oneRmKeyFor = (exerciseName: string): OneRmKey | null => KEY_BY_EXERCISE.get(exerciseName) ?? null;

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
const repMax = (oneRm: number, reps: number) => (reps <= 1 ? oneRm : oneRm / (1 + reps / 30));
export const floorHalf = (n: number) => Math.floor(n * 2) / 2;

export type SetLike = { weightKg: number | null; reps: string | null; rpe: number | null };

/**
 * Estimated 1RM from one set, in the lift's unit (kg, kg added for pull-ups, kg per hand for Bulgarians).
 * Strength: Epley on reps + reps in reserve (10 − RPE, at most 3; no RPE counts as a max effort).
 * Weightlifting: reps only (RPE there is about speed, not failure), complexes count as singles.
 * Pull-ups: the same on bodyweight + added load, minus bodyweight.
 */
export function setE1rm(key: OneRmKey, set: SetLike, bodyweight: number | null): number | null {
  return estimateE1rm(ONE_RM_LIFTS[key].kind, set, bodyweight);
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
  manual: Partial<Record<OneRmKey, number | null>>,
  since: Partial<Record<OneRmKey, string>>,
  sets: OneRmSetRow[],
  fallbackBodyweight: number | null,
): Record<OneRmKey, OneRmInfo> {
  const best = new Map<OneRmKey, OneRmSource & { value: number }>();
  for (const s of sets) {
    if (!s.done) continue;
    const key = oneRmKeyFor(s.exerciseName);
    if (!key) continue;
    const cut = since[key];
    if (cut && new Date(s.updatedAt).getTime() <= new Date(cut).getTime()) continue;
    const est = setE1rm(key, s, s.bodyweight ?? fallbackBodyweight);
    if (est == null) continue;
    const value = floorHalf(est);
    const cur = best.get(key);
    if (!cur || value > cur.value) {
      best.set(key, { value, week: s.week, day: s.day, date: s.date, exerciseName: s.exerciseName, weightKg: s.weightKg, reps: s.reps, rpe: s.rpe });
    }
  }
  const out = {} as Record<OneRmKey, OneRmInfo>;
  for (const key of ONE_RM_KEYS) {
    const m = manual[key] ?? null;
    const auto = best.get(key) ?? null;
    const useAuto = auto != null && (m == null || auto.value > m);
    out[key] = { value: useAuto ? auto!.value : m, manual: m, auto, source: useAuto ? "auto" : m != null ? "manual" : null };
  }
  return out;
}

export const sourceText = (s: OneRmSource) =>
  `W${s.week}${s.day ?? ""} ${s.exerciseName}: ${s.weightKg != null ? `${s.weightKg} kg × ` : ""}${s.reps ?? "?"}${s.rpe != null ? ` @ RPE ${s.rpe}` : ""}`;

export const fmtOneRm = (key: OneRmKey, v: number | null) => {
  if (v == null) return "–";
  const unit = ONE_RM_LIFTS[key].unit;
  return unit === "+kg" ? `+${v} kg` : unit === "kg/hand" ? `${v} kg/hand` : `${v} kg`;
};

// ─── Charles' strength standards ─────────────────────────────────────────────

export type StandardProgress = {
  label: string;
  target: string;
  /** Goal in kg for you (at your bodyweight), in the standard's own terms (×5 added for pull-ups, ×8 per hand…). */
  goalText: string | null;
  /** Your number in the same terms, estimated from the 1RM. */
  mine: number | null;
  mineText: string | null;
  pct: number | null;
  keys: OneRmKey[];
};

/** Charles' standards — goals to chase, not requirements — measured against the 1RMs in force. */
export function standardsProgress(oneRms: Partial<Record<OneRmKey, number | null>>, bodyweight: number | null): StandardProgress[] {
  const bw = bodyweight && bodyweight > 0 ? bodyweight : null;
  const pctOf = (mine: number | null, goal: number | null) => (mine != null && goal ? Math.round((mine / goal) * 100) : null);
  const kg = (n: number) => `${floorHalf(n)} kg`;
  const rows: StandardProgress[] = [];
  const oneRmStd = (label: string, target: string, factor: number, key: OneRmKey) => {
    const goal = bw ? bw * factor : null;
    const mine = oneRms[key] ?? null;
    rows.push({ label, target, goalText: goal ? kg(goal) : null, mine, mineText: mine != null ? `1RM ${mine} kg` : null, pct: pctOf(mine, goal), keys: [key] });
  };
  oneRmStd("Back squat", "2 × bodyweight", 2, "squat");
  oneRmStd("Deadlift", "2 × bodyweight", 2, "deadlift");
  oneRmStd("Bench press", "1.5 × bodyweight", 1.5, "bench");

  const pull = oneRms.pullUp ?? null;
  const pullGoal = bw ? bw * 0.5 : null;
  const pull5 = pull != null && bw ? floorHalf(repMax(bw + pull, 5) - bw) : null;
  rows.push({
    label: "Weighted pull-up ×5",
    target: "+50% bodyweight",
    goalText: pullGoal ? `+${kg(pullGoal)} × 5` : null,
    mine: pull5,
    mineText: pull5 != null ? `≈ +${pull5} kg × 5` : null,
    pct: pctOf(pull5, pullGoal),
    keys: ["pullUp"],
  });

  const bss = oneRms.bss ?? null;
  const bss8 = bss != null ? floorHalf(repMax(bss, 8)) : null;
  rows.push({
    label: "Bulgarian split squat ×8",
    target: "40–50% bodyweight per hand",
    goalText: bw ? `${floorHalf(bw * 0.4)}–${kg(bw * 0.5)}/hand × 8` : null,
    mine: bss8,
    mineText: bss8 != null ? `≈ ${bss8} kg/hand × 8` : null,
    pct: pctOf(bss8, bw ? bw * 0.5 : null),
    keys: ["bss"],
  });

  const cleans = [oneRms.hangClean, oneRms.powerClean].filter((v): v is number => v != null);
  const clean = cleans.length ? Math.max(...cleans) : null;
  rows.push({
    label: "Clean",
    target: "1–1.5 × bodyweight",
    goalText: bw ? `${floorHalf(bw)}–${kg(bw * 1.5)}` : null,
    mine: clean,
    mineText: clean != null ? `1RM ${clean} kg` : null,
    pct: pctOf(clean, bw),
    keys: ["hangClean", "powerClean"],
  });
  return rows;
}
