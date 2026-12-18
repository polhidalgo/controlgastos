import { adjustForReadiness, isWarmup, type ProgramModel, type Exercise, type Readiness } from "./program-model";
import { estimateE1rm, floorHalf, type LiftKind } from "./one-rm";

/** Leading rep count of a logged reps string: "6" → 6, "5/side" → 10, "8–10" → 8, "30 s" → null. */
export function repCount(reps: string | null | undefined): number | null {
  if (!reps) return null;
  if (/^\d+(?:\s*\+\s*\d+)+$/.test(reps.trim())) return reps.split("+").reduce((s, n) => s + Number(n), 0);
  const m = reps
    .trim()
    .toLowerCase()
    .match(/^(\d+)(?:\s*[–-]\s*\d+)?(\s*\/\s*(side|leg|hand|arm))?$/);
  if (!m) return null;
  return Number(m[1]) * (m[2] ? 2 : 1);
}

// Reps for tonnage may cover both limbs or all movements in a complex.
// Strength estimation always uses one side and the lift's own loading rule.
export function exerciseEstimate(program: ProgramModel, set: LoggedSet, bodyweight: number | null): number | null {
  if (!set.done) return null;
  const kind: LiftKind =
    program.liftFor(set.exerciseName)?.kind ??
    (program.exerciseOfSet(set)?.type === "Weightlifting"
      ? "weightlifting"
      : /pull.?ups?|chin.?ups?|\bdips?\b/i.test(set.exerciseName)
        ? "bodyweight"
        : "strength");
  const e = estimateE1rm(kind, set, bodyweight);
  return e == null ? null : floorHalf(e);
}

export function sessionLoad(s: { sessionRpe: string | number | null; durationMin: number | null }) {
  return (Number(s.sessionRpe) || 0) * (s.durationMin ?? 0);
}

export function adjustedPlan(exercises: Exercise[], readiness: Readiness | null) {
  let sets = 0,
    workSets = 0,
    contacts = 0;
  for (const ex of exercises) {
    const adj = adjustForReadiness(ex, readiness);
    if (adj.skipped) continue;
    sets += adj.sets;
    if (!isWarmup(ex)) workSets += adj.sets;
    contacts += adj.sets * ex.contactsPerSet;
  }
  return { sets, workSets, contacts };
}

export function weeklyPlan(
  program: ProgramModel,
  week: number,
  sessions: { kind: string; day: string | null; readiness: Readiness | null }[],
) {
  return program.codes.reduce(
    (total, code) => {
      const readiness = sessions.find((s) => s.kind === "strength" && s.day === code)?.readiness ?? null;
      const plan = adjustedPlan(program.dayExercises(week, code), readiness);
      return { sets: total.sets + plan.workSets, contacts: total.contacts + plan.contacts };
    },
    { sets: 0, contacts: 0 },
  );
}

export function jumpContacts(done: boolean, reps: string | null, planned: number) {
  return done && planned > 0 ? (repCount(reps) ?? planned) : 0;
}

export type LoggedSet = {
  exerciseKey: string;
  exerciseName: string;
  weightKg: number | null;
  reps: string | null;
  rpe: number | null;
  done: boolean;
};

/** Volume load (kg × reps) of done sets with a numeric weight. */
export function tonnage(sets: LoggedSet[]): number {
  return sets.reduce((sum, s) => {
    const r = repCount(s.reps);
    return s.done && s.weightKg && r ? sum + s.weightKg * r : sum;
  }, 0);
}

/** Ground contacts from done sets of jump exercises (falls back to the planned reps). */
export function contactsDone(sets: LoggedSet[], program: Pick<ProgramModel, "exerciseOfSet">): number {
  return sets.reduce((sum, s) => {
    const ex = program.exerciseOfSet(s); // a swapped jump counts as what was really done (unknown names: no contacts)
    return sum + jumpContacts(s.done, s.reps, ex?.contactsPerSet ?? 0);
  }, 0);
}

/** Postgres numerics come back padded ("72.50"); show them as typed ("72.5"). */
export const cleanNum = (v: string | null | undefined): string | null => (v == null || v === "" ? null : String(Number(v)));

export const fmtKg = (n: number | null | undefined) => (n == null ? "–" : `${Number.isInteger(n) ? n : n.toFixed(1)}`);

/** Heart-rate block of an imported session, in the shape HeartRatePanel expects. */
export function heartRateData(
  s: {
    device: string | null;
    durationMin: number | null;
    avgHr: number | null;
    maxHr: number | null;
    minHr: number | null;
    calories: number | null;
    trainingEffect: string | null;
    anaerobicEffect: string | null;
    trainingLoad: number | null;
    trimp: number | null;
    hrZones: number[] | null;
    hrSeries: [number, number][] | null;
    source: string | null;
  },
  zoneMax: number | null,
) {
  if (!s.source) return null;
  return {
    device: s.device,
    durationMin: s.durationMin,
    avgHr: s.avgHr,
    maxHr: s.maxHr,
    minHr: s.minHr,
    calories: s.calories,
    trainingEffect: s.trainingEffect == null ? null : Number(s.trainingEffect),
    anaerobicEffect: s.anaerobicEffect == null ? null : Number(s.anaerobicEffect),
    trainingLoad: s.trainingLoad,
    trimp: s.trimp,
    zones: s.hrZones,
    series: s.hrSeries,
    zoneMax,
  };
}
