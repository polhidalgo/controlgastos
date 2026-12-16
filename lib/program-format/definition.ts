// The standard S&C program format (v1): what a program is, independent of the app's code.
// The same definition is written to / read from the .xlsx template (lib/program-format/xlsx-*.ts).

export const FORMAT_VERSION = 1;

/** Drives the app's logic: load column, main-lift charts, traffic-light cuts, jump contacts. */
export const EXERCISE_TYPES = ["Warm-up", "Weightlifting", "Main", "Jump", "Power", "Accessory"] as const;
export type ExerciseType = (typeof EXERCISE_TYPES)[number];

export const PLAN_TYPES = ["Session", "Mat", "Mat + optional conditioning", "Conditioning", "Rest"] as const;
export type PlanType = (typeof PLAN_TYPES)[number];

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const LIFT_UNITS = ["kg", "+kg", "kg/hand"] as const;
export const LIFT_KINDS = ["strength", "weightlifting", "bodyweight"] as const;
export const GUIDE_SECTIONS = ["Rules", "Session order", "Mat fit", "Accessories", "Weightlifting", "Conditioning"] as const;
export type GuideSection = (typeof GUIDE_SECTIONS)[number];

export type SessionDef = { code: string; name: string; focus: string; duration: string };
export type ScheduleDay = { day: (typeof DAYS)[number]; plan: PlanType; session: string | null; note: string; duration: string };
export type PhaseDef = {
  name: string;
  fromWeek: number;
  toWeek: number;
  goal: string;
  mainLifts: string;
  weightlifting: string;
  plyometrics: string;
  conditioning: string;
};
export type WeekNote = { week: number; note: string };
export type ExerciseDef = {
  week: number;
  session: string;
  /** "7a": number = position, letter = superset member. */
  order: string;
  block: string;
  type: ExerciseType;
  name: string;
  /** As written: "4" or "1+3". */
  setsLabel: string;
  sets: number;
  reps: string;
  intensity: string;
  /** 0.8 = 80 % of the 1RM in `lift`. */
  pct: number | null;
  lift: string | null;
  rest: string;
  notes: string;
  video: string | null;
  contactsPerSet: number;
};
export type LiftDef = {
  key: string;
  name: string;
  short: string;
  unit: (typeof LIFT_UNITS)[number];
  kind: (typeof LIFT_KINDS)[number];
  /** Exercises whose done sets raise this 1RM. */
  exercises: string[];
  /** Variants of the lift (dumbbells, incline, front squat…): same family, but they never set the 1RM. */
  related?: string[];
};
export type StandardDef = {
  label: string;
  target: string;
  /** Goal as × bodyweight (added load for bodyweight lifts, per hand for kg/hand). */
  goal: number;
  rangeFrom: number | null;
  rangeTo: number | null;
  reps: number;
  /** Best of these lifts counts. */
  lifts: string[];
};
export type ConditioningDef = { week: number; system: string; main: string; alternative: string; optional: string; video: string | null };
export type ProtocolDef = {
  code: string;
  system: string;
  name: string;
  work: string;
  rest: string;
  sets: string;
  intensity: string;
  equipment: string;
  purpose: string;
  video: string | null;
};
export type GuideItem = { section: GuideSection; title: string; text: string; video: string | null };

export type ProgramDefinition = {
  formatVersion: typeof FORMAT_VERSION;
  name: string;
  description: string;
  /** What the weekly-review agent needs to know about this program (sport, method, rules). */
  coachContext: string;
  /** Optional credit shown on the login screen, e.g. "Charles Allan Price's method". */
  method: string;
  /** Optional: whose strength standards ("Charles" → "Charles' standards"). */
  standardsBy: string;
  weeks: number;
  sessions: SessionDef[];
  schedule: ScheduleDay[];
  phases: PhaseDef[];
  weekNotes: WeekNote[];
  exercises: ExerciseDef[];
  lifts: LiftDef[];
  standards: StandardDef[];
  conditioning: ConditioningDef[];
  protocols: ProtocolDef[];
  guide: GuideItem[];
};

/** A problem found reading a program file, with where to fix it. */
export type Issue = { level: "error" | "warning"; sheet: string; row?: number; column?: string; message: string };

/** "4" → 4, "1+3" → 4. */
export const setsFromLabel = (label: string): number =>
  label
    .split("+")
    .map((x) => Number(x.trim()))
    .reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);

export const exerciseKey = (e: Pick<ExerciseDef, "week" | "session" | "order">) => `w${e.week}-${e.session}-${e.order}`;
