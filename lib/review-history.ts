// Week-over-week references for the weekly review: per-exercise history with a like-for-like comparison,
// CMJ against baseline and last week, and the athlete's exercise notes. Pure functions over loaded rows.
import { e1rm, fmtKg, repCount, type LoggedSet } from "./metrics";
import type { Exercise, ProgramModel } from "./program-model";
import { prettyDate } from "./dates";

const DAY_ORDER: Record<string, number> = { A: 0, B: 1, C: 2 };

export type SetRowLite = LoggedSet & { sessionId: string; week: number; day: string | null; date: string; bodyweight: number | null };
export type NoteRow = { sessionId: string; exerciseKey: string; note: string; week: number; day: string | null; date: string };
export type SessionLite = {
  id: string;
  kind: string;
  week: number;
  day: string | null;
  date: string;
  cmjCm: string | null;
  readiness: string | null;
  sessionRpe: string | null;
  durationMin: number | null;
};

/** One exercise in one session: its done sets and what they add up to. */
export type Occurrence = {
  sessionId: string;
  week: number;
  day: string;
  date: string;
  plan: Exercise | undefined;
  sets: LoggedSet[];
  top: LoggedSet | null;
  bestE1rm: number | null;
  /** Bodyweight added to the load for pull-ups/dips, so e1RM compares the whole system mass. */
  bodyweight: number;
};

const BODYWEIGHT_LOADED = /pull.?ups?|chin.?ups?|\bdips?\b/i;

const order = (o: { date: string; day: string | null }) => `${o.date}|${DAY_ORDER[o.day ?? ""] ?? 9}`;
const tag = (o: { week: number; day: string | null }) => `W${o.week}${o.day ?? ""}`;
const pctText = (pct: number) => `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;
export const planText = (ex: Exercise | undefined) => (ex ? `${ex.setsLabel}×${ex.reps} @ ${ex.intensity}` : null);
export const setText = (s: LoggedSet) =>
  `${s.weightKg != null ? `${fmtKg(s.weightKg)}kg×` : ""}${s.reps ?? "?"}${s.rpe != null ? `@${s.rpe}` : ""}`;

/** Heaviest set; ties go to more reps, then lower RPE. */
export function topSet(sets: LoggedSet[]): LoggedSet | null {
  return (
    sets
      .filter((s) => s.weightKg != null)
      .sort(
        (a, b) =>
          b.weightKg! - a.weightKg! || (repCount(b.reps) ?? 0) - (repCount(a.reps) ?? 0) || (a.rpe ?? 10) - (b.rpe ?? 10),
      )[0] ?? null
  );
}

export function bestE1rm(sets: LoggedSet[], bodyweight = 0): number | null {
  let best: number | null = null;
  for (const s of sets) {
    const v = e1rm(s.weightKg == null ? null : s.weightKg + bodyweight, repCount(s.reps), s.rpe);
    if (v != null && (best == null || v > best)) best = v;
  }
  return best;
}

/** Done strength sets grouped by exercise name (the same exercise keeps its name across weeks), oldest first. */
export function indexOccurrences(sets: SetRowLite[], program: ProgramModel): Map<string, Occurrence[]> {
  const byKey = new Map<string, Occurrence>();
  for (const s of sets) {
    if (!s.done || !s.day) continue;
    const k = `${s.exerciseName}|${s.sessionId}`;
    let o = byKey.get(k);
    if (!o) {
      const bodyweight = BODYWEIGHT_LOADED.test(s.exerciseName) ? (s.bodyweight ?? 0) : 0;
      o = { sessionId: s.sessionId, week: s.week, day: s.day, date: s.date, plan: program.exerciseByKey(s.exerciseKey), sets: [], top: null, bestE1rm: null, bodyweight };
      byKey.set(k, o);
    }
    o.sets.push(s);
  }
  const byName = new Map<string, Occurrence[]>();
  for (const [k, o] of byKey) {
    o.top = topSet(o.sets);
    o.bestE1rm = bestE1rm(o.sets, o.bodyweight);
    const name = k.slice(0, k.lastIndexOf("|"));
    (byName.get(name) ?? byName.set(name, []).get(name)!).push(o);
  }
  for (const list of byName.values()) list.sort((a, b) => order(a).localeCompare(order(b)));
  return byName;
}

/**
 * The extra lines under one exercise of the week: its notes, the previous times it was done and a like-for-like
 * comparison with the last time (e1RM normalises reps and RPE; plan and mesocycle changes are spelled out).
 */
export function exerciseContext(
  ex: Exercise,
  session: { id: string; date: string; day: string | null },
  occurrences: Map<string, Occurrence[]>,
  notes: NoteRow[],
  /** Exercise really done in a slot (⇄ Swap), defaults to the plan. History follows the real exercise. */
  nameOf: (sessionId: string, exerciseKey: string) => string,
  program: ProgramModel,
): string[] {
  const out: string[] = [];
  const noteHere = notes.find((n) => n.sessionId === session.id && n.exerciseKey === ex.key);
  if (noteHere) out.push(`  note: "${noteHere.note}"`);

  const real = nameOf(session.id, ex.key);
  const list = occurrences.get(real) ?? [];
  const cur = list.find((o) => o.sessionId === session.id);
  const earlier = list.filter((o) => o.sessionId !== session.id && order(o) < order(session));
  if (earlier.length) {
    const recent = earlier.slice(-3).reverse();
    out.push(
      `  previous: ${recent
        .map((o) => `${tag(o)} ${o.top ? `top ${setText(o.top)}` : `${o.sets.length} sets`}${o.bestE1rm ? ` (e1RM ${o.bestE1rm}${o.bodyweight ? ` incl. ${fmtKg(o.bodyweight)} kg BW` : ""})` : ""}${o.plan && planText(o.plan) !== planText(ex) ? ` [plan ${planText(o.plan)}]` : ""}`)
        .join(" · ")}`,
    );
    if (cur) out.push(`  vs ${tag(earlier[earlier.length - 1])}: ${compare(cur, earlier[earlier.length - 1], earlier, program)}`);
  }

  const fam = familyLine(real, session, occurrences, program);
  if (fam) out.push(fam);

  const pastNotes = notes
    .filter((n) => n.sessionId !== session.id && nameOf(n.sessionId, n.exerciseKey) === real && order(n) < order(session))
    .slice(-2);
  if (pastNotes.length) out.push(`  earlier notes: ${pastNotes.map((n) => `${tag(n)} "${n.note}"`).join(" · ")}`);
  return out;
}

const DAY_MS = 86_400_000;

/**
 * For a variant of a 1RM lift (dumbbell bench for bench…): which family it belongs to, and the athlete's own
 * ratio to the main lift when both were done within 14 days of each other — never a generic conversion.
 */
export function familyLine(
  name: string,
  session: { id: string; date: string; day: string | null },
  occurrences: Map<string, Occurrence[]>,
  program: ProgramModel,
): string | null {
  const lift = program.variantOf(name);
  if (!lift) return null;
  const upTo = (o: Occurrence) => o.sessionId === session.id || order(o) < order(session);
  const variant = (occurrences.get(name) ?? []).filter((o) => upTo(o) && o.bestE1rm != null);
  const main = lift.exercises.flatMap((n) => occurrences.get(n) ?? []).filter((o) => upTo(o) && o.bestE1rm != null);
  let ratio: string | null = null;
  if (lift.kind === "strength") {
    for (const v of [...variant].reverse()) {
      const near = main
        .map((m) => ({ m, gap: Math.abs(Date.parse(m.date) - Date.parse(v.date)) }))
        .filter((x) => x.gap <= 14 * DAY_MS)
        .sort((a, b) => a.gap - b.gap)[0]?.m;
      if (near) {
        ratio = `your own ratio: e1RM ${v.bestE1rm} kg = ${(v.bestE1rm! / near.bestE1rm!).toFixed(2)}× the ${lift.short} e1RM of ${near.bestE1rm} kg (${tag(v)} vs ${tag(near)})`;
        break;
      }
    }
  }
  return `  family: ${lift.name} variant${ratio ? `; ${ratio}` : ""}`;
}

export function compare(cur: Occurrence, prev: Occurrence, earlier: Occurrence[], program: ProgramModel): string {
  const parts: string[] = [];
  if (cur.bestE1rm != null && prev.bestE1rm != null) {
    const pct = ((cur.bestE1rm - prev.bestE1rm) / prev.bestE1rm) * 100;
    parts.push(`e1RM ${prev.bestE1rm} → ${cur.bestE1rm} kg (${pctText(pct)}${pct <= -3 ? " DOWN" : pct >= 2 ? " UP" : ", within noise"})`);
  }
  if (cur.top && prev.top) {
    parts.push(`top set ${setText(prev.top)} → ${setText(cur.top)}`);
    const sameWork = cur.top.weightKg === prev.top.weightKg && repCount(cur.top.reps) === repCount(prev.top.reps);
    if (sameWork && cur.top.rpe != null && prev.top.rpe != null && cur.top.rpe - prev.top.rpe >= 1) {
      parts.push(`same load and reps felt harder (RPE +${cur.top.rpe - prev.top.rpe})`);
    }
  }
  const bests = earlier.map((o) => o.bestE1rm ?? 0);
  if (cur.bestE1rm != null && cur.bestE1rm > Math.max(0, ...bests)) parts.push("best e1RM so far");

  const pm = program.weekMeta(prev.week)?.meso;
  const cm = program.weekMeta(cur.week)?.meso;
  const pp = planText(prev.plan);
  const cp = planText(cur.plan);
  if (pm && cm && pm !== cm) parts.push(`new mesocycle (${pm} → ${cm}): compare e1RM, not raw load`);
  if (pp && cp && pp !== cp) parts.push(`plan ${pp} → ${cp}`);
  // Same rep target in the same mesocycle: check the progression rule against the last set of last time.
  if (prev.plan && cur.plan && prev.plan.reps === cur.plan.reps && pm === cm) {
    const last = prev.sets[prev.sets.length - 1];
    if (last?.rpe != null && last.weightKg != null && cur.top?.weightKg != null && prev.top?.weightKg != null) {
      const diff = cur.top.weightKg - prev.top.weightKg;
      const d = `${diff >= 0 ? "+" : ""}${fmtKg(diff)} kg`;
      parts.push(
        last.rpe <= 7
          ? `rule: last set was RPE ${last.rpe} → add 2.5–3 kg; did ${d}${diff >= 2.5 ? " ✓" : " (not applied)"}`
          : `rule: last set was RPE ${last.rpe} → repeat the load; did ${d}${diff === 0 ? " ✓" : diff > 0 ? " (went up anyway)" : " (went down)"}`,
      );
    }
  }
  return parts.join(" · ") || "no comparable sets";
}

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/**
 * CMJ against a baseline (mean of the first 3 readings) and last week, with the mat load of the 48 h before each
 * reading. One reading per session has roughly ±5 % noise, so the flags only fire on bigger or repeated drops.
 */
export function cmjBlock(all: SessionLite[], week: number): string[] {
  const readings = all
    .filter((s) => s.kind === "strength" && s.cmjCm && s.week <= week)
    .map((s) => ({ ...s, cm: Number(s.cmjCm) }))
    .sort((a, b) => order(a).localeCompare(order(b)));
  if (!readings.length) return ["\n## CMJ", "Not logged yet."];

  const mats = all.filter((s) => s.kind === "mat");
  const matLoad48 = (date: string) =>
    mats
      .filter((m) => m.date === addDays(date, -1) || m.date === addDays(date, -2))
      .reduce((sum, m) => sum + (Number(m.sessionRpe) || 0) * (m.durationMin ?? 0), 0);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const baseline = mean(readings.slice(0, 3).map((r) => r.cm));
  const vsBase = (cm: number) => ((cm - baseline) / baseline) * 100;

  const lines = [`\n## CMJ (cm) — baseline ${baseline.toFixed(1)} (mean of the first ${Math.min(3, readings.length)} readings)`];
  for (const r of readings) {
    lines.push(
      `- ${tag(r)} ${prettyDate(r.date)}: ${r.cm} cm (${pctText(vsBase(r.cm))} vs baseline) · traffic light ${r.readiness ?? "?"} · mat load in the 48 h before: ${matLoad48(r.date)} AU`,
    );
  }

  const thisWeek = readings.filter((r) => r.week === week);
  const lastWeek = readings.filter((r) => r.week === week - 1);
  const best = readings.reduce((a, b) => (b.cm > a.cm ? b : a));
  let falling = 0;
  for (let i = readings.length - 1; i > 0 && readings[i].cm < readings[i - 1].cm; i--) falling++;
  const summary = [
    thisWeek.length ? `this week mean ${mean(thisWeek.map((r) => r.cm)).toFixed(1)}` : "none this week",
    thisWeek.length && lastWeek.length
      ? `vs last week mean ${mean(lastWeek.map((r) => r.cm)).toFixed(1)}: ${pctText(((mean(thisWeek.map((r) => r.cm)) - mean(lastWeek.map((r) => r.cm))) / mean(lastWeek.map((r) => r.cm))) * 100)}`
      : null,
    `best ${best.cm} (${tag(best)})`,
    falling ? `falling ${falling} reading${falling > 1 ? "s" : ""} in a row` : null,
  ].filter(Boolean);
  lines.push(`Summary: ${summary.join(" · ")}.`);

  const lastTwo = readings.slice(-2);
  if ((lastTwo.length === 2 && lastTwo.every((r) => vsBase(r.cm) <= -5)) || falling >= 3) {
    lines.push("FATIGUE FLAG: two readings in a row ≥5% below baseline, or three falling readings in a row.");
  } else if (vsBase(readings[readings.length - 1].cm) <= -5) {
    lines.push("Watch: the latest reading is ≥5% below baseline (a single reading can be noise).");
  }
  return lines;
}
