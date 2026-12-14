import data from "./program-data.json";

// ─── Types ────────────────────────────────────────────────────────────────────

export type StrengthDay = "A" | "B" | "C";
export type OneRmKey = "squat" | "deadlift" | "bench" | "hangSnatch" | "hangClean";
export type Readiness = "green" | "amber" | "red";

export type Exercise = {
  key: string; // "w1-A-7a"
  week: number;
  day: StrengthDay;
  order: string; // "7a"
  block: string;
  name: string;
  sets: number;
  setsLabel: string; // "4" or "1+3"
  reps: string;
  intensity: string;
  pct: number | null;
  ref: OneRmKey | null;
  rest: string;
  notes: string;
  video: string | null;
  videoSource: "long" | "library" | "none";
  contactsPerSet: number;
};

export type WeekMeta = {
  week: number;
  meso: string;
  contacts: { A: number; B: number; C: number; total: number };
  dropHeight: string;
};

export const TOTAL_WEEKS = 8;
export const WEEKS = data.weeks as WeekMeta[];
export const EXERCISES = data.exercises as Exercise[];

export const ONE_RM_LABELS: Record<OneRmKey, string> = {
  squat: "Back squat",
  deadlift: "Deadlift",
  bench: "Bench press",
  hangSnatch: "Hang power snatch",
  hangClean: "Hang power clean",
};

export const DAY_INFO: Record<StrengthDay, { weekday: string; focus: string }> = {
  A: { weekday: "Monday", focus: "Snatch, contrast squat, bench & pull-ups, RDL, neck isometrics, triceps" },
  B: { weekday: "Wednesday", focus: "Plyo block, contrast deadlift, unilateral, press & row, grip" },
  C: { weekday: "Friday", focus: "Clean, med ball, secondary/ballistic squat, hamstrings, incline & row, neck, arms & forearms" },
};

// ─── Lookups ──────────────────────────────────────────────────────────────────

export function getWeekMeta(week: number): WeekMeta | undefined {
  return WEEKS.find((w) => w.week === week);
}

export function getDayExercises(week: number, day: StrengthDay): Exercise[] {
  return EXERCISES.filter((e) => e.week === week && e.day === day);
}

export const WARMUP_BLOCK = "Warm-up";

/** Groups exercises by superset number (warm-up items share one group): "4a","4b" → group "4". */
export function groupBySuperset(list: Exercise[]): { group: string; block: string; items: Exercise[] }[] {
  const groups: { group: string; block: string; items: Exercise[] }[] = [];
  for (const ex of list) {
    const g = ex.block === WARMUP_BLOCK ? "warm-up" : ex.order.replace(/[a-z]$/, "");
    const last = groups[groups.length - 1];
    if (last && last.group === g) last.items.push(ex);
    else groups.push({ group: g, block: ex.block, items: [ex] });
  }
  return groups;
}

const JUMP_BLOCKS = new Set(["Light plyometrics", "Plyometric block", "Contrast jump", "Upper-body contrast"]);
const MAIN_BLOCKS = new Set(["Main strength", "Secondary strength"]);

/** Whether the set row should show a kg input. */
export function tracksLoad(ex: Exercise): boolean {
  return ex.block !== WARMUP_BLOCK && !JUMP_BLOCKS.has(ex.block);
}

export function isMainLift(ex: Exercise): boolean {
  return MAIN_BLOCKS.has(ex.block) || ex.block === "Weightlifting";
}

/** Target load from % × 1RM, rounded to the nearest 2.5 kg (same as the spreadsheet). */
export function targetLoad(ex: Exercise, oneRms: Partial<Record<OneRmKey, number | null>>): number | null {
  if (!ex.pct || !ex.ref) return null;
  const rm = oneRms[ex.ref];
  if (!rm) return null;
  return Math.round((ex.pct * rm) / 2.5) * 2.5;
}

// ─── Daily traffic light ─────────────────────────────────────────────────────

export const READINESS_INFO: Record<Readiness, { label: string; rule: string; color: string }> = {
  green: { label: "Green", rule: "Normal session.", color: "#12a36a" },
  amber: { label: "Amber", rule: "Drop 1 set from the main lifts and the jumps.", color: "#e8930c" },
  red: { label: "Red", rule: "Technique-only weightlifting, accessories, then go home.", color: "#f0383b" },
};

const AMBER_CUT = new Set(["Main strength", "Secondary strength", "Contrast jump", "Light plyometrics", "Plyometric block"]);
const RED_SKIP = new Set([...AMBER_CUT, "Med ball", "Upper-body contrast"]);

/** Planned sets after applying the traffic light, and whether the block is skipped. */
export function adjustForReadiness(ex: Exercise, readiness: Readiness | null): { sets: number; skipped: boolean; note?: string } {
  if (readiness === "amber" && AMBER_CUT.has(ex.block)) {
    return { sets: Math.max(1, ex.sets - 1), skipped: false, note: "Amber: −1 set" };
  }
  if (readiness === "red") {
    if (RED_SKIP.has(ex.block)) return { sets: ex.sets, skipped: true, note: "Red day: skip" };
    if (ex.block === "Weightlifting") return { sets: ex.sets, skipped: false, note: "Red day: light, technique only" };
  }
  return { sets: ex.sets, skipped: false };
}

/** Planned ground contacts for a day (lower-body jumps). */
export function plannedContacts(week: number, day: StrengthDay): number {
  return getDayExercises(week, day).reduce((sum, e) => sum + e.sets * e.contactsPerSet, 0);
}

/** First number of seconds in a rest string: "2 min" → 120, "90 s–2 min" → 90, "60–90 s" → 60. */
export function restSeconds(rest: string): number | null {
  const m = rest.match(/(\d+)(?:–\d+)?\s*(min|s)/);
  if (!m) return null;
  return Number(m[1]) * (m[2] === "min" ? 60 : 1);
}

// ─── Conditioning ─────────────────────────────────────────────────────────────

export type ConditioningWeek = {
  week: number;
  system: string;
  main: string;
  alternative: string;
  optional: string;
  video: string;
};

const yt = (id: string) => `https://www.youtube.com/watch?v=${id}`;

export const CONDITIONING: ConditioningWeek[] = [
  { week: 1, system: "Aerobic base", main: "A1 · 40 min continuous in zone 2", alternative: "A2 · 5 min hard / 2 min easy ×4", optional: "A1 · 30 min", video: yt("Wt63Pa_OKVw") },
  { week: 2, system: "Aerobic base", main: "A2 · 5 min hard / 2 min easy ×5", alternative: "A1 · 45 min continuous", optional: "A1 · 30–40 min", video: yt("Wt63Pa_OKVw") },
  { week: 3, system: "Aerobic power", main: "P1 · Norwegian: 4 min at ≥90% / 3 min at 60–70% ×4", alternative: "P2 · 3 min at 8/10 / 2 min ×6", optional: "A1 · 45 min", video: yt("sdxxhuYj-PU") },
  { week: 4, system: "Glycolytic", main: "G1 · 2 blocks of (15 s all-out / 45 s ×3), 3 min between blocks", alternative: "G4 · 30 s / 30 s ×8", optional: "A1 · 30–40 min", video: yt("Wt63Pa_OKVw") },
  { week: 5, system: "Glycolytic", main: "G1 · 3 blocks of (15 s all-out / 45 s ×3), 3 min between blocks", alternative: "G3 · Hill sprints 30–45 s ×6, walk down", optional: "A1 · 30–40 min", video: yt("Y67duHHjq1U") },
  { week: 6, system: "Glycolytic", main: "G2 · 45 s hard / 75 s ×8–10", alternative: "G3 · Hill sprints 45–60 s ×8, walk down", optional: "A1 · 30 min", video: yt("sdxxhuYj-PU") },
  { week: 7, system: "Alactic", main: "L1 · 2 blocks of (15 s all-out / 50 s ×4), 3 min between blocks", alternative: "L2 · Sled 10–15 m ×8, full recovery", optional: "A1 · 30 min easy", video: yt("sdxxhuYj-PU") },
  { week: 8, system: "Alactic", main: "L1 · 3 blocks of (15 s all-out / 50 s ×5), 3 min between blocks", alternative: "L3 · Hills 8–10 s ×10, walk down", optional: "A1 · 30 min easy", video: yt("sdxxhuYj-PU") },
];

export type Protocol = {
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

export const PROTOCOLS: Protocol[] = [
  { code: "A1", system: "Aerobic base", name: "Zone 2 continuous", work: "30–60 min", rest: "—", sets: "1 block", intensity: "50–70% (you can talk)", equipment: "Air bike, row, ski, run or swim", purpose: "Recover between efforts and between sessions", video: yt("Wt63Pa_OKVw") },
  { code: "A2", system: "Aerobic base", name: "Aerobic intervals", work: "3–10 min (e.g. 5)", rest: "2–3 min easy", sets: "5–10 (e.g. 5–6)", intensity: "60–80%", equipment: "Any machine", purpose: "Aerobic base, easier to sustain than continuous", video: yt("Wt63Pa_OKVw") },
  { code: "A3", system: "Aerobic base", name: "Long block at moderate pace", work: "20–60 min", rest: "—", sets: "1 block", intensity: "7–8 / 10", equipment: "Machine or run", purpose: "Aerobic base with a bit more intensity", video: yt("7b4vT38-l78") },
  { code: "P1", system: "Aerobic power", name: "Norwegian 4×4", work: "4 min", rest: "3 min at 60–70%", sets: "4", intensity: "≥90%", equipment: "Air bike, ski or row", purpose: "Raise the aerobic ceiling", video: yt("sdxxhuYj-PU") },
  { code: "P2", system: "Aerobic power", name: "2–5 min intervals", work: "2–5 min", rest: "90 s–2 min", sets: "3–10", intensity: "8 / 10", equipment: "Any machine", purpose: "Alternative to the Norwegian 4×4", video: yt("7b4vT38-l78") },
  { code: "G1", system: "Glycolytic", name: "Sprint endurance", work: "15 s all-out", rest: "45 s still", sets: "3 blocks of 3, 3 min between blocks (~20 min)", intensity: "Max", equipment: "Air bike, row or ski", purpose: "15–30 s scrambles", video: yt("Wt63Pa_OKVw") },
  { code: "G2", system: "Glycolytic", name: "Long lactic", work: "30–90 s", rest: "60–90 s", sets: "8–12", intensity: "8–9 / 10", equipment: "Any machine", purpose: "Tolerate acidity in long exchanges", video: yt("sdxxhuYj-PU") },
  { code: "G3", system: "Glycolytic", name: "Hill sprints", work: "30–60 s uphill", rest: "Walk down (60–90 s)", sets: "5–10", intensity: "Max sustainable", equipment: "Hill", purpose: "Same as G2, outdoors", video: yt("Y67duHHjq1U") },
  { code: "G4", system: "Glycolytic", name: "Short intervals", work: "30–90 s", rest: "30–90 s (30/30, 60/60, 60/90 or 90/60)", sets: "6–10 (until pace drops)", intensity: "8–10 / 10", equipment: "Any machine", purpose: "Shorter alternative", video: yt("7b4vT38-l78") },
  { code: "L1", system: "Alactic", name: "Alactic sprints", work: "15 s all-out", rest: "50 s", sets: "4–5 per block, 2–3 blocks, 2–4 min between", intensity: "Max", equipment: "Air bike, row, ski or hill", purpose: "Power and repeated max efforts", video: yt("sdxxhuYj-PU") },
  { code: "L2", system: "Alactic", name: "Sled sprints", work: "10–15 m push", rest: "Full recovery (≥60 s)", sets: "6–10", intensity: "Max", equipment: "Sled", purpose: "Horizontal power (driving, takedowns)", video: null },
  { code: "L3", system: "Alactic", name: "Short hills", work: "8–10 s", rest: "Walk down (≥60 s)", sets: "8–10", intensity: "Max", equipment: "Hill", purpose: "No-machine alternative", video: yt("Y67duHHjq1U") },
];

export const CONDITIONING_NOTES = [
  "Aerobic first (the aerobic base comes first), glycolytic during the max-strength block, alactic when the goal is power.",
  "Saturday, or after lifting on the same day — never before strength work (apart from the 3 nasal minutes). No finishers at the end of a strength session.",
  "If that week's mat training is already hard, swap the optional session for rest: Charles prefers rest over extra conditioning.",
  "Power and anaerobic capacity separate the best wrestlers — on top of a good aerobic base (study 4).",
];

export function getConditioningWeek(week: number): ConditioningWeek | undefined {
  return CONDITIONING.find((c) => c.week === week);
}

// ─── Guide content (from the program workbook) ───────────────────────────────

export const RULES: { title: string; detail: string }[] = [
  { title: "Intensity", detail: "Almost every set at RPE 7–9 (1–3 reps in reserve). The % is a guide: if the RPE doesn't match, the RPE wins." },
  { title: "Progression", detail: "If the last set was only \"slightly hard\", add 2.5–3 kg next session; otherwise repeat the load." },
  { title: "Week 1 without a 1RM", detail: "Work by RPE, log your loads and estimate your 1RMs, then fill them in under Settings." },
  { title: "Daily traffic light", detail: "The 3 nasal minutes tell you how you are. Green: normal session. Amber: drop 1 set from the main lifts and jumps. Red: technique weightlifting, accessories and go home." },
  { title: "Jumps", detail: "Stop the set when technique drops. If your countermovement jump (CMJ) falls several sessions in a row, cut contacts." },
  { title: "Straps", detail: "On heavy rows and deadlifts, if grip limits you — as long as you can hold at least 40% of bodyweight per hand without them." },
  { title: "Grip and neck", detail: "Always last, so you don't reach weightlifting, deadlifts and rows with a tired grip." },
  { title: "Conditioning", detail: "After lifting or on another day; no finishers. If the mat is already hard, rest on the extra day." },
  { title: "Duration", detail: "60–70 min max. If you're short on time, cut accessories to 1–2 sets." },
];

export const SESSION_ORDER: { step: string; what: string }[] = [
  { step: "1 · Warm-up", what: "3 min air bike, row or ski with nasal breathing only, 2 mobility drills and 2 core exercises" },
  { step: "2 · Plyometrics", what: "Days A and C: 2 light-tier variations. Day B: full block (light, intensive and deep tier)" },
  { step: "3 · Weightlifting", what: "Day A snatch, Day C clean — fresh, before strength work" },
  { step: "4 · Contrast main lift", what: "Heavy set, 30 s, then jumps; 2–3 min between rounds" },
  { step: "5 · Push + pull superset", what: "90 s–2 min between exercises" },
  { step: "6 · Accessories", what: "Unilateral or hamstrings, neck, arms, forearms, grip, and hanging core last" },
];

export const WEEK_TEMPLATE: { day: string; session: string; content: string; duration: string }[] = [
  { day: "Mon", session: "Day A", content: DAY_INFO.A.focus, duration: "60–70 min" },
  { day: "Tue", session: "Mat", content: "Your own mat plan", duration: "—" },
  { day: "Wed", session: "Day B", content: DAY_INFO.B.focus, duration: "60–70 min" },
  { day: "Thu", session: "Mat / optional conditioning", content: "See Conditioning", duration: "20–45 min" },
  { day: "Fri", session: "Day C", content: DAY_INFO.C.focus, duration: "60–70 min" },
  { day: "Sat", session: "Conditioning", content: "This week's energy-system session", duration: "20–45 min" },
  { day: "Sun", session: "Rest", content: "—", duration: "—" },
];

export const MAT_FIT =
  "Fitting the mat (Charles): with 2–4 mat days, lift on alternate days; with 4–6, lift on mat days — weights first, 1–2 h apart — grouping hard days so the next one is easy. Allow 48–72 h between intense jump sessions (studies 1 and 21): Mon/Wed/Fri covers it.";

export const MESOCYCLES: { name: string; weeks: string; goal: string; mainLifts: string; weightlifting: string; plyo: string; conditioning: string }[] = [
  { name: "M1 · Base strength", weeks: "1–3", goal: "Accumulate volume at RPE 7–8, weightlifting technique and extensive/deep plyometrics", mainLifts: "4–5 sets × 5–6 at 60–78% (RPE 7–8)", weightlifting: "Technical complexes and hang clean at 60–72.5%", plyo: "235–264 contacts/week · light, medium and deep tier", conditioning: "Aerobic and aerobic power" },
  { name: "M2 · Max strength", weeks: "4–6", goal: "Heavier loads (80–90%) with fewer reps; reactive plyometrics with 30–40 cm drops", mainLifts: "4–5 sets × 2–4 at 75–90% (RPE 8–9)", weightlifting: "Hang snatch and hang clean, 2–3 reps at 75–85%", plyo: "255–268 contacts/week · ping, intensive and 30–40 cm drop jumps", conditioning: "Glycolytic (lactic)" },
  { name: "M3 · Power & speed", weeks: "7–8", goal: "Move medium-heavy loads at max speed: ballistics, contrasts and high-intensity jumps", mainLifts: "4–6 sets × 2–3 at 75–85% at max speed + optional 3RM test", weightlifting: "Snatch complexes and power clean from the floor at 80–85%", plyo: "226–230 contacts/week · high intensity and 40–50 cm drop jumps", conditioning: "Alactic" },
];

export const ACCESSORY_DOSE =
  "Accessories: M1 3×8–10 at RPE 7–8 · M2 3–4×5–8 at RPE 8–9 · M3 3×4–8 explosive. Rest: main lifts 2–3 min, weightlifting 2 min, supersets 90 s–2 min, accessories 60–90 s.";

/** Charles' strength standards — goals to chase, not requirements. */
export const STANDARDS: { label: string; target: string; factor: number; ref?: OneRmKey }[] = [
  { label: "Back squat", target: "2 × bodyweight", factor: 2, ref: "squat" },
  { label: "Deadlift", target: "2 × bodyweight", factor: 2, ref: "deadlift" },
  { label: "Bench press", target: "1.5 × bodyweight", factor: 1.5, ref: "bench" },
  { label: "Weighted pull-up (added load ×5)", target: "+50% bodyweight", factor: 0.5 },
  { label: "Bulgarian split squat (per hand ×8)", target: "40–50% bodyweight", factor: 0.5 },
  { label: "Clean", target: "1–1.5 × bodyweight", factor: 1, ref: "hangClean" },
];

export const WEIGHTLIFTING_GUIDE: { name: string; why: string; video: string }[] = [
  { name: "Hang High Pull", why: "Learn the explosive pull", video: "https://www.youtube.com/shorts/_xavvLZu27U" },
  { name: "Overhead Squat Tutorial", why: "Snatch receiving position", video: "https://www.youtube.com/shorts/5h8x94pGU94" },
  { name: "Snatch Balance Tutorial", why: "Get under the bar fast", video: "https://www.youtube.com/shorts/anONOIT-_mY" },
  { name: "Hang Power Snatch", why: "Main lift in M2", video: "https://www.youtube.com/shorts/uHHC4hC2O2I" },
  { name: "Hang Snatch", why: "Full squat receive", video: "https://www.youtube.com/shorts/XuB0k9XT_QU" },
  { name: "Snatch High Pull to Hang Snatch Complex", why: "Alternative to the M3 complex", video: "https://www.youtube.com/shorts/Z6gVE-iNFmA" },
  { name: "Kettlebell Swing | Banded", why: "Substitute if the barbell lifts aren't there yet", video: "https://www.youtube.com/shorts/OF4gqJ9i464" },
  { name: "Grappler's Elbow | Therabar 2×15", why: "Optional warm-up if the elbow is cranky", video: "https://www.youtube.com/shorts/6N_MxKEfcv8" },
  { name: "Wrist Rocks 10–20 each", why: "Optional daily wrist mobility", video: "https://www.youtube.com/shorts/6DPeG-n_OZI" },
];

export const MAT_TYPES = ["No-Gi", "Gi", "Wrestling", "Open mat", "Competition class", "Drilling / technique"] as const;
