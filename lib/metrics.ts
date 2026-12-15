import { EXERCISES, type Exercise } from "./program";

const BY_KEY = new Map(EXERCISES.map((e) => [e.key, e]));
export const exerciseByKey = (key: string): Exercise | undefined => BY_KEY.get(key);
const BY_NAME = new Map(EXERCISES.map((e) => [e.name, e]));
/** The program exercise a logged set really was: its slot, or the program exercise it was swapped for. */
export const exerciseOfSet = (s: { exerciseKey: string; exerciseName: string }): Exercise | undefined => {
  const slot = BY_KEY.get(s.exerciseKey);
  return slot && slot.name === s.exerciseName ? slot : BY_NAME.get(s.exerciseName);
};

/** Leading rep count of a logged reps string: "6" → 6, "5/side" → 10, "8–10" → 8, "30 s" → null. */
export function repCount(reps: string | null | undefined): number | null {
  if (!reps) return null;
  const m = reps.trim().match(/^(\d+)(?:\s*[–-]\s*\d+)?(\s*\/\s*(side|leg|hand))?$/);
  if (!m) return null;
  return Number(m[1]) * (m[2] ? 2 : 1);
}

/** Estimated 1RM (Epley) adjusted for reps in reserve: reps + (10 − RPE). Capped to ≤ 10 effective reps. */
export function e1rm(weightKg: number | null, reps: number | null, rpe: number | null): number | null {
  if (!weightKg || !reps || reps < 1) return null;
  const rir = rpe ? Math.max(0, 10 - rpe) : 0;
  const effective = reps + rir;
  if (effective > 10) return null;
  return Math.round(weightKg * (1 + effective / 30) * 10) / 10;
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
export function contactsDone(sets: LoggedSet[]): number {
  return sets.reduce((sum, s) => {
    const ex = exerciseOfSet(s); // a swapped jump counts as what was really done (unknown names: no contacts)
    if (!s.done || !ex || ex.contactsPerSet === 0) return sum;
    return sum + (repCount(s.reps) ?? ex.contactsPerSet);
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
