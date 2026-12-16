// The program the app runs today (lib/program-data.json + the constants in lib/program.ts and lib/one-rm.ts),
// expressed in the standard format. It's what "Export" writes and, later, the seed for program #1.
import {
  ACCESSORY_DOSE,
  CONDITIONING,
  CONDITIONING_NOTES,
  DAY_INFO,
  EXERCISES,
  MAT_FIT,
  MESOCYCLES,
  PROTOCOLS,
  RULES,
  SESSION_ORDER,
  TOTAL_WEEKS,
  WEEK_TEMPLATE,
  WEEKS,
  WEIGHTLIFTING_GUIDE,
  type StrengthDay,
} from "../program";
import { FORMAT_VERSION, type ExerciseType, type LiftDef, type ProgramDefinition, type ScheduleDay } from "./definition";

/** The 1RMs of the built-in program (they were fixed in lib/one-rm.ts before programs were importable). */
export const BUILT_IN_LIFTS: LiftDef[] = [
  { key: "squat", name: "Back squat", short: "squat", unit: "kg", kind: "strength", exercises: ["Back Squat", "Back Squat w/2 second Pause at bottom"], related: ["Front Squat with Straps", "Zercher Squat"] },
  { key: "deadlift", name: "Deadlift", short: "deadlift", unit: "kg", kind: "strength", exercises: ["Barbell Deadlift"], related: ["Trap Bar Deadlifts", "Romanian Deadlift w/tempo", "Snatch Grip RDL"] },
  {
    key: "bench",
    name: "Bench press",
    short: "bench",
    unit: "kg",
    kind: "strength",
    exercises: ["Barbell Bench", "Bench Press w/2 second pause"],
    related: ["Dumbbell Bench", "Incline Bench Press", "Dumbbell Incline Bench Press", "High Incline DB Bench"],
  },
  {
    key: "hangSnatch",
    name: "Hang power snatch",
    short: "hang power snatch",
    unit: "kg",
    kind: "weightlifting",
    exercises: ["High Pull + Hang Snatch + Overhead Squat (complex)", "Hang Power Snatch", "Hang Power Snatch + Hang Snatch (complex)"],
  },
  { key: "hangClean", name: "Hang power clean", short: "hang power clean", unit: "kg", kind: "weightlifting", exercises: ["Hang Power Clean"] },
  { key: "powerClean", name: "Power clean (floor)", short: "power clean", unit: "kg", kind: "weightlifting", exercises: ["Power Clean (from the floor)"] },
  {
    key: "pullUp",
    name: "Weighted pull-up",
    short: "weighted pull-up",
    unit: "+kg",
    kind: "bodyweight",
    exercises: ["Weighted Pull Ups", "Pull Up - neutral/weighted", "Chest To Bar Pull Up"],
  },
  { key: "bss", name: "Bulgarian split squat", short: "Bulgarian split squat", unit: "kg/hand", kind: "strength", exercises: ["Bulgarian Split Squat"], related: ["Zercher Split Squat", "Deficit Reverse Lunge | High Box"] },
];

/** Block names of the current program → the standard exercise types (same app behaviour). */
export const TYPE_OF_BLOCK: Record<string, ExerciseType> = {
  "Warm-up": "Warm-up",
  Weightlifting: "Weightlifting",
  "Main strength": "Main",
  "Secondary strength": "Main",
  "Plyometric block": "Jump",
  "Light plyometrics": "Jump",
  "Contrast jump": "Jump",
  "Upper-body contrast": "Jump",
  "Med ball": "Power",
};

const COACH_CONTEXT = `You are an experienced strength & conditioning coach for an advanced grappler (No-Gi/BJJ and wrestling) who is running an 8-week S&C block built on Charles Allan Price's method: 3 full-body sessions a week (Day A Mon, Day B Wed, Day C Fri), 1 conditioning session (Sat) plus an optional one, and his own mat training on the other days. Mesocycles: M1 base strength (weeks 1–3), M2 max strength (4–6), M3 power & speed (7–8).

Program rules you must apply:
- Almost all sets at RPE 7–9. The % of 1RM is only a guide; when RPE and % disagree, RPE wins.
- Progression: if the last set was only "slightly hard" (about RPE 7 or less), add 2.5–3 kg next session; otherwise repeat the load.
- Daily traffic light from the 3-min nasal warm-up: green = normal; amber = drop 1 set from main lifts and jumps; red = technique weightlifting + accessories only.
- Jumps: stop a set when technique drops; if CMJ falls for several sessions in a row, cut contacts.
- Grip and neck work always last. Conditioning after lifting or on another day, no finishers; if the mat week was hard, the optional conditioning becomes rest.
- Sessions should last 60–70 min; if short on time, accessories go to 1–2 sets.`;

const range = (weeks: string): [number, number] => {
  const [a, b] = weeks.split(/[–-]/).map((x) => Number(x.trim()));
  return [a, b ?? a];
};

let memo: ProgramDefinition | null = null;
/** Built once per server instance; treat as read-only. */
export function currentProgramDefinition(): ProgramDefinition {
  return (memo ??= buildCurrentProgramDefinition());
}

function buildCurrentProgramDefinition(): ProgramDefinition {
  const days: ScheduleDay["day"][] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const schedule: ScheduleDay[] = WEEK_TEMPLATE.map((t, i) => {
    const session = /^Day ([A-C])$/.exec(t.session)?.[1] ?? null;
    const plan: ScheduleDay["plan"] = session
      ? "Session"
      : t.session === "Mat"
        ? "Mat"
        : t.session.startsWith("Mat /")
          ? "Mat + optional conditioning"
          : t.session === "Conditioning"
            ? "Conditioning"
            : "Rest";
    return {
      day: days[i],
      plan,
      session,
      note: session ? "" : t.content === "—" ? "" : t.content,
      duration: t.duration === "—" ? "" : t.duration,
    };
  });

  return {
    formatVersion: FORMAT_VERSION,
    name: "8-week S&C · wrestling & grappling (advanced)",
    description: "Based on Charles Allan Price's method and the plyometrics study base.",
    coachContext: COACH_CONTEXT,
    method: "Charles Allan Price's method",
    standardsBy: "Charles",
    weeks: TOTAL_WEEKS,
    sessions: (["A", "B", "C"] as StrengthDay[]).map((code) => ({ code, name: `Day ${code}`, focus: DAY_INFO[code].focus, duration: "60–70 min" })),
    schedule,
    phases: MESOCYCLES.map((m) => {
      const [fromWeek, toWeek] = range(m.weeks);
      return {
        name: m.name,
        fromWeek,
        toWeek,
        goal: m.goal,
        mainLifts: m.mainLifts,
        weightlifting: m.weightlifting,
        plyometrics: m.plyo,
        conditioning: m.conditioning,
      };
    }),
    weekNotes: WEEKS.map((w) => ({ week: w.week, note: /^no/i.test(w.dropHeight) ? "no drop jumps" : `${w.dropHeight} drops` })),
    exercises: EXERCISES.map((e) => ({
      week: e.week,
      session: e.day,
      order: e.order,
      block: e.block,
      type: TYPE_OF_BLOCK[e.block] ?? "Accessory",
      name: e.name,
      setsLabel: e.setsLabel,
      sets: e.sets,
      reps: e.reps,
      intensity: e.intensity,
      pct: e.pct,
      lift: e.ref,
      rest: e.rest,
      notes: e.notes,
      video: e.video,
      contactsPerSet: e.contactsPerSet,
    })),
    lifts: BUILT_IN_LIFTS.map((l) => ({ ...l, exercises: [...l.exercises], related: [...(l.related ?? [])] })),
    standards: [
      { label: "Back squat", target: "2 × bodyweight", goal: 2, rangeFrom: null, rangeTo: null, reps: 1, lifts: ["squat"] },
      { label: "Deadlift", target: "2 × bodyweight", goal: 2, rangeFrom: null, rangeTo: null, reps: 1, lifts: ["deadlift"] },
      { label: "Bench press", target: "1.5 × bodyweight", goal: 1.5, rangeFrom: null, rangeTo: null, reps: 1, lifts: ["bench"] },
      { label: "Weighted pull-up ×5", target: "+50% bodyweight", goal: 0.5, rangeFrom: null, rangeTo: null, reps: 5, lifts: ["pullUp"] },
      { label: "Bulgarian split squat ×8", target: "40–50% bodyweight per hand", goal: 0.5, rangeFrom: 0.4, rangeTo: 0.5, reps: 8, lifts: ["bss"] },
      { label: "Clean", target: "1–1.5 × bodyweight", goal: 1, rangeFrom: 1, rangeTo: 1.5, reps: 1, lifts: ["hangClean", "powerClean"] },
    ],
    conditioning: CONDITIONING.map((c) => ({ ...c, video: c.video || null })),
    protocols: PROTOCOLS.map((p) => ({ ...p })),
    guide: [
      ...RULES.map((r) => ({ section: "Rules" as const, title: r.title, text: r.detail, video: null })),
      ...SESSION_ORDER.map((s) => ({ section: "Session order" as const, title: s.step, text: s.what, video: null })),
      { section: "Mat fit" as const, title: "", text: MAT_FIT, video: null },
      { section: "Accessories" as const, title: "", text: ACCESSORY_DOSE, video: null },
      ...WEIGHTLIFTING_GUIDE.map((w) => ({ section: "Weightlifting" as const, title: w.name, text: w.why, video: w.video })),
      ...CONDITIONING_NOTES.map((t) => ({ section: "Conditioning" as const, title: "", text: t, video: null })),
    ],
  };
}
