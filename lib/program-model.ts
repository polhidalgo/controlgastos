// The program the app runs, built from a ProgramDefinition (the standard format). Pure: no JSON import, no DB,
// so the same code works on the server and in client components. Replaces the fixed A/B/C, 8 weeks,
// Mon/Wed/Fri and block-name rules that used to live in lib/program.ts.
import type { ExerciseType, GuideItem, GuideSection, LiftDef, ProgramDefinition, ScheduleDay, SessionDef } from "./program-format/definition";

export type Readiness = "green" | "amber" | "red";

export type Exercise = {
  key: string; // "w1-A-7a"
  week: number;
  day: string; // session code
  order: string;
  block: string;
  type: ExerciseType;
  name: string;
  sets: number;
  setsLabel: string;
  reps: string;
  intensity: string;
  pct: number | null;
  /** 1RM lift key the % refers to. */
  ref: string | null;
  rest: string;
  notes: string;
  video: string | null;
  contactsPerSet: number;
};

export type WeekMeta = { week: number; meso: string; contacts: Record<string, number> & { total: number }; note: string };

export type DayPlan =
  | { type: "strength"; day: string }
  | { type: "mat"; optionalConditioning: boolean }
  | { type: "conditioning" }
  | { type: "rest" };

export const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const MAT_TYPES = ["No-Gi", "Gi", "Wrestling", "Open mat", "Competition class", "Drilling / technique"] as const;

// ─── Rules by exercise type ──────────────────────────────────────────────────

export const isWarmup = (ex: Pick<Exercise, "type">) => ex.type === "Warm-up";
/** Whether the set row shows a kg input. */
export const tracksLoad = (ex: Pick<Exercise, "type">) => ex.type !== "Warm-up" && ex.type !== "Jump";
/** Main lifts: shown on cards, charted on Progress, detailed for the agent. */
export const isMainLift = (ex: Pick<Exercise, "type">) => ex.type === "Main" || ex.type === "Weightlifting";

export const READINESS_INFO: Record<Readiness, { label: string; rule: string; color: string }> = {
  green: { label: "Green", rule: "Normal session.", color: "#12a36a" },
  amber: { label: "Amber", rule: "Drop 1 set from the main lifts and the jumps.", color: "#e8930c" },
  red: { label: "Red", rule: "Technique-only weightlifting, accessories, then go home.", color: "#f0383b" },
};

/** Planned sets after the traffic light: amber −1 set on main lifts and lower-body jumps; red skips them and power work. */
export function adjustForReadiness(ex: Exercise, readiness: Readiness | null): { sets: number; skipped: boolean; note?: string } {
  if (readiness === "amber" && (ex.type === "Main" || (ex.type === "Jump" && ex.contactsPerSet > 0))) {
    return { sets: Math.max(1, ex.sets - 1), skipped: false, note: "Amber: −1 set" };
  }
  if (readiness === "red") {
    if (ex.type === "Main" || ex.type === "Jump" || ex.type === "Power") return { sets: ex.sets, skipped: true, note: "Red day: skip" };
    if (ex.type === "Weightlifting") return { sets: ex.sets, skipped: false, note: "Red day: light, technique only" };
  }
  return { sets: ex.sets, skipped: false };
}

/** Groups exercises by superset number (warm-up items share one group): "4a","4b" → group "4". */
export function groupBySuperset(list: Exercise[]): { group: string; block: string; items: Exercise[] }[] {
  const groups: { group: string; block: string; items: Exercise[] }[] = [];
  for (const ex of list) {
    const g = isWarmup(ex) ? "warm-up" : ex.order.replace(/[a-z]$/, "");
    const last = groups[groups.length - 1];
    if (last && last.group === g) last.items.push(ex);
    else groups.push({ group: g, block: ex.block, items: [ex] });
  }
  return groups;
}

/** First number of seconds in a rest string: "2 min" → 120, "90 s–2 min" → 90, "60–90 s" → 60. */
export function restSeconds(rest: string): number | null {
  const m = rest.match(/(\d+)(?:–\d+)?\s*(min|s)/);
  if (!m) return null;
  return Number(m[1]) * (m[2] === "min" ? 60 : 1);
}

/** Target load from % × 1RM, rounded to the nearest 2.5 kg. */
export function targetLoad(ex: Pick<Exercise, "pct" | "ref">, oneRms: Partial<Record<string, number | null>>): number | null {
  if (!ex.pct || !ex.ref) return null;
  const rm = oneRms[ex.ref];
  if (!rm) return null;
  return Math.round((ex.pct * rm) / 2.5) * 2.5;
}

// ─── The program ─────────────────────────────────────────────────────────────

export type ProgramStatus = "draft" | "active" | "finished";

export class ProgramModel {
  readonly weeks: number;
  readonly codes: string[];
  readonly exercises: Exercise[];
  readonly lifts: LiftDef[];
  private readonly byKey: Map<string, Exercise>;
  private readonly byName: Map<string, Exercise>;
  private readonly liftByExercise: Map<string, LiftDef>;
  private readonly liftByVariant: Map<string, LiftDef>;

  constructor(
    readonly id: string,
    readonly def: ProgramDefinition,
    readonly startDate: string,
    readonly status: ProgramStatus = "active",
    readonly finishedAt: Date | null = null,
  ) {
    this.weeks = def.weeks;
    this.codes = def.sessions.map((s) => s.code);
    this.exercises = def.exercises.map((e) => ({
      key: `w${e.week}-${e.session}-${e.order}`,
      week: e.week,
      day: e.session,
      order: e.order,
      block: e.block,
      type: e.type,
      name: e.name,
      sets: e.sets,
      setsLabel: e.setsLabel,
      reps: e.reps,
      intensity: e.intensity,
      pct: e.pct,
      ref: e.lift,
      rest: e.rest,
      notes: e.notes,
      video: e.video,
      contactsPerSet: e.contactsPerSet,
    }));
    this.lifts = def.lifts;
    this.byKey = new Map(this.exercises.map((e) => [e.key, e]));
    this.byName = new Map();
    for (const e of this.exercises) if (!this.byName.has(e.name)) this.byName.set(e.name, e);
    this.liftByExercise = new Map(def.lifts.flatMap((l) => l.exercises.map((n) => [n, l] as const)));
    this.liftByVariant = new Map(def.lifts.flatMap((l) => (l.related ?? []).map((n) => [n, l] as const)));
  }

  get name() {
    return this.def.name;
  }

  dayExercises(week: number, code: string): Exercise[] {
    return this.exercises.filter((e) => e.week === week && e.day === code);
  }

  exerciseByKey(key: string): Exercise | undefined {
    return this.byKey.get(key);
  }

  /** The program exercise a logged set really was: its slot, or the exercise it was swapped for. */
  exerciseOfSet(s: { exerciseKey: string; exerciseName: string }): Exercise | undefined {
    const slot = this.byKey.get(s.exerciseKey);
    return slot && slot.name === s.exerciseName ? slot : this.byName.get(s.exerciseName);
  }

  phaseOf(week: number) {
    return this.def.phases.find((p) => week >= p.fromWeek && week <= p.toWeek);
  }

  weekMeta(week: number): WeekMeta | undefined {
    if (week < 1 || week > this.weeks) return undefined;
    const contacts = { total: 0 } as Record<string, number> & { total: number };
    for (const c of this.codes) {
      contacts[c] = this.plannedContacts(week, c);
      contacts.total += contacts[c];
    }
    return { week, meso: this.phaseOf(week)?.name ?? "", contacts, note: this.def.weekNotes.find((n) => n.week === week)?.note ?? "" };
  }

  plannedContacts(week: number, code: string): number {
    return this.dayExercises(week, code).reduce((sum, e) => sum + e.sets * e.contactsPerSet, 0);
  }

  get hasContacts(): boolean {
    return this.exercises.some((e) => e.contactsPerSet > 0);
  }

  session(code: string): (SessionDef & { offset: number; weekday: string }) | undefined {
    const s = this.def.sessions.find((x) => x.code === code);
    if (!s) return undefined;
    const offset = this.offsetOf(code);
    return { ...s, offset, weekday: offset >= 0 ? WEEKDAY_NAMES[offset] : "" };
  }

  /** Day of the week (0 = Monday) a session is planned on, −1 when it has no day. */
  offsetOf(code: string): number {
    return this.def.schedule.findIndex((d) => d.plan === "Session" && d.session === code);
  }

  scheduleDay(offset: number): ScheduleDay | undefined {
    return this.def.schedule[offset];
  }

  /** What the week template plans on a day (0 = Monday). */
  planForOffset(offset: number): DayPlan {
    const d = this.def.schedule[offset];
    if (!d) return { type: "rest" };
    switch (d.plan) {
      case "Session":
        return d.session ? { type: "strength", day: d.session } : { type: "rest" };
      case "Mat":
        return { type: "mat", optionalConditioning: false };
      case "Mat + optional conditioning":
        return { type: "mat", optionalConditioning: true };
      case "Conditioning":
        return { type: "conditioning" };
      default:
        return { type: "rest" };
    }
  }

  /** First day of the week planned as conditioning, −1 if none. */
  get conditioningOffset(): number {
    return this.def.schedule.findIndex((d) => d.plan === "Conditioning");
  }

  get optionalConditioningOffset(): number {
    return this.def.schedule.findIndex(d => d.plan === "Mat + optional conditioning");
  }

  get hasConditioning(): boolean {
    return this.def.conditioning.length > 0;
  }

  conditioningWeek(week: number) {
    return this.def.conditioning.find((c) => c.week === week);
  }

  guide(section: GuideSection): GuideItem[] {
    return this.def.guide.filter((g) => g.section === section);
  }

  liftFor(exerciseName: string): LiftDef | null {
    return this.liftByExercise.get(exerciseName) ?? null;
  }

  /** The 1RM lift an exercise is a variant of (same family, never sets the 1RM). */
  variantOf(exerciseName: string): LiftDef | null {
    return this.liftByExercise.has(exerciseName) ? null : (this.liftByVariant.get(exerciseName) ?? null);
  }

  lift(key: string): LiftDef | undefined {
    return this.def.lifts.find((l) => l.key === key);
  }

  /** Each exercise once (first time it appears, warm-ups out): what the ⇄ Swap sheet offers. */
  catalog(): { name: string; block: string; video: string | null; contactsPerSet:number }[] {
    const seen = new Map<string, { name: string; block: string; video: string | null; contactsPerSet:number }>();
    for (const e of this.exercises) if (!isWarmup(e) && !seen.has(e.name)) seen.set(e.name, { name: e.name, block: e.block, video: e.video, contactsPerSet:e.contactsPerSet });
    return [...seen.values()];
  }

  /** Last day of the program. */
  endOffsetDays(): number {
    return this.weeks * 7 - 1;
  }
}

/** "Charles" → "Charles'", "Mike" → "Mike's". */
export const possessive = (name: string) => (/s$/i.test(name) ? `${name}'` : `${name}'s`);

/** Small helper for numbers in copy: 3 → "Three". */
export const numberWord = (n: number) =>
  ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"][n] ?? String(n);
