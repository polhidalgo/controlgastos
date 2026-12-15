// "Did the program work?" — everything logged during a program, summarised for the exported workbook
// (Progression, Set log and Session log sheets). Read-only output: the importer ignores these sheets.
import "server-only";
import { getAllExerciseNotes, getAllSessions, getAllSetLogs, getAllSwaps, getOneRmSets, getSettings, scopeSets } from "../data";
import { prettyDate, programWeek, todayISO, weekDayDate, weekStartDate } from "../dates";
import { contactsDone, tonnage, type LoggedSet } from "../metrics";
import { estimateE1rm, floorHalf, type LiftKind } from "../one-rm";
import type { ProgramModel } from "../program-model";
import { setText, topSet } from "../review-history";
import { exerciseKey, type ProgramDefinition } from "./definition";
import { standardResults } from "./standards";

export type Verdict = "Improved" | "Maintained" | "Dropped" | "Only 1 week" | "No data";

export type LiftProgress = {
  key: string;
  name: string;
  unit: string;
  start: number | null;
  now: number | null;
  /** Best estimated 1RM of each week (null when not trained). */
  weekly: (number | null)[];
  firstWeek: number | null;
  lastWeek: number | null;
  trendPct: number | null;
  verdict: Verdict;
};

export type Progression = {
  program: string;
  exportedOn: string;
  startDate: string;
  endDate: string;
  weeks: number;
  currentWeek: number;
  status: string;
  summary: { label: string; value: string }[];
  lifts: LiftProgress[];
  standards: { label: string; target: string; goal: string; start: string; now: string; startPct: number | null; nowPct: number | null }[];
  weekly: {
    week: number;
    phase: string;
    reached: boolean;
    sessionsDone: number;
    sessionsPlanned: number;
    setsDone: number;
    setsPlanned: number;
    tonnage: number;
    contactsDone: number;
    contactsPlanned: number;
    avgRpe: number | null;
    strengthLoad: number;
    matSessions: number;
    matLoad: number;
    conditioning: number;
    cmj: number | null;
    cmjVsBaselinePct: number | null;
    bodyweight: number | null;
    green: number;
    amber: number;
    red: number;
  }[];
  exercises: {
    name: string;
    type: string;
    swappedFor: string;
    weeks: string;
    first: string;
    firstE1rm: number | null;
    last: string;
    lastE1rm: number | null;
    changePct: number | null;
    verdict: Verdict;
  }[];
  notes: { week: number; day: string; exercise: string; kind: string; text: string }[];
  setLog: (string | number | null)[][];
  sessionLog: (string | number | null)[][];
};

const NOISE = 2.5; // % — e1RM changes inside ±2.5 % are noise
export const verdictOf = (first: number | null, last: number | null, points: number): { pct: number | null; verdict: Verdict } => {
  if (!points || first == null || last == null) return { pct: null, verdict: "No data" };
  if (points < 2) return { pct: null, verdict: "Only 1 week" };
  const pct = Math.round(((last - first) / first) * 1000) / 10;
  return { pct, verdict: pct >= NOISE ? "Improved" : pct <= -NOISE ? "Dropped" : "Maintained" };
};

const num = (v: string | null | undefined) => (v == null || v === "" ? null : Number(v));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);

export async function buildProgression(program: ProgramModel): Promise<Progression> {
  const def: ProgramDefinition = program.def;
  const [settings, startSettings, sessions, setRows, notes, swaps, oneRmSets] = await Promise.all([
    // A finished program is measured at its end, not with the sets of the programs after it.
    program.status === "active" ? getSettings({}, program) : getSettings({ untilWeek: def.weeks }, program),
    getSettings({ beforeWeek: 1 }, program),
    getAllSessions(program.id),
    getAllSetLogs(program.id),
    getAllExerciseNotes(program.id),
    getAllSwaps(program.id),
    getOneRmSets(program.lifts.flatMap((l) => l.exercises)),
  ]);
  const today = todayISO();
  const startDate = settings.startDate;
  const endDate = weekDayDate(startDate, def.weeks, 6);
  const currentWeek = Math.min(def.weeks, Math.max(0, programWeek(startDate, today)));
  const finished = today > endDate;
  const bwFallback = settings.bodyweight;
  const exByKey = new Map(def.exercises.map((e) => [exerciseKey(e), e]));
  const phaseOf = (w: number) => def.phases.find((p) => w >= p.fromWeek && w <= p.toWeek)?.name ?? "";
  const swapOf = new Map(swaps.map((x) => [`${x.sessionId}|${x.exerciseKey}`, x.exerciseName]));
  const strength = sessions.filter((s) => s.kind === "strength").sort((a, b) => a.date.localeCompare(b.date));
  const sessionById = new Map(sessions.map((s) => [s.id, s]));

  // ── 1RMs and their weekly best estimate
  // This program's sets only: the weekly columns are its weeks.
  const scoped = scopeSets(oneRmSets, {}).filter((s) => s.programId === program.id);
  const lifts: LiftProgress[] = def.lifts.map((l) => {
    const weekly: (number | null)[] = Array.from({ length: def.weeks }, () => null);
    for (const s of scoped) {
      if (program.liftFor(s.exerciseName)?.key !== l.key || s.week < 1 || s.week > def.weeks) continue;
      const est = estimateE1rm(l.kind, s, s.bodyweight ?? bwFallback);
      if (est == null) continue;
      const v = floorHalf(est);
      if (weekly[s.week - 1] == null || v > weekly[s.week - 1]!) weekly[s.week - 1] = v;
    }
    const weeksWith = weekly.map((v, i) => (v != null ? i + 1 : 0)).filter(Boolean);
    const firstWeek = weeksWith[0] ?? null;
    const lastWeek = weeksWith[weeksWith.length - 1] ?? null;
    const { pct, verdict } = verdictOf(firstWeek ? weekly[firstWeek - 1] : null, lastWeek ? weekly[lastWeek - 1] : null, weeksWith.length);
    const key = l.key as keyof typeof settings.oneRms;
    return {
      key: l.key,
      name: l.name,
      unit: l.unit,
      start: startSettings.oneRms[key] ?? null,
      now: settings.oneRms[key] ?? null,
      weekly,
      firstWeek,
      lastWeek,
      trendPct: pct,
      verdict,
    };
  });

  // ── Standards, at the start and now
  const bw = settings.bodyweight;
  const at = (oneRms: Record<string, number | null>) => standardResults(def.standards, def.lifts, oneRms, bw);
  const s0 = at(startSettings.oneRms);
  const s1 = at(settings.oneRms);
  const standards = s1.map((s, i) => ({
    label: s.label,
    target: s.target,
    goal: s.goalText ?? "",
    start: s0[i].mineText ?? "—",
    now: s.mineText ?? "—",
    startPct: s0[i].pct,
    nowPct: s.pct,
  }));

  // ── Week by week
  const dayIndex = (code: string) => def.schedule.findIndex((d) => d.plan === "Session" && d.session === code);
  const plannedDate = (w: number, code: string) => weekDayDate(startDate, w, Math.max(0, dayIndex(code)));
  const cmjReadings = strength.filter((s) => s.cmjCm != null).map((s) => Number(s.cmjCm));
  const cmjBaseline = mean(cmjReadings.slice(0, 3));
  const logged: (LoggedSet & { sessionId: string })[] = setRows.map((s) => ({
    sessionId: s.sessionId,
    exerciseKey: s.exerciseKey,
    exerciseName: s.exerciseName,
    weightKg: num(s.weightKg),
    reps: s.reps,
    rpe: num(s.rpe),
    done: s.done,
  }));
  const doneSessions = new Set(logged.filter((s) => s.done).map((s) => s.sessionId));
  const weekly = Array.from({ length: def.weeks }, (_, i) => {
    const w = i + 1;
    const codes = [...new Set(def.exercises.filter((e) => e.week === w).map((e) => e.session))];
    const ws = sessions.filter((s) => s.week === w);
    const st = ws.filter((s) => s.kind === "strength");
    const ids = new Set(st.map((s) => s.id));
    const sets = logged.filter((s) => ids.has(s.sessionId));
    const work = (s: { exerciseKey: string }) => exByKey.get(s.exerciseKey)?.type !== "Warm-up";
    const rpes = st.map((s) => Number(s.sessionRpe)).filter((n) => n > 0);
    const cmjs = st.map((s) => Number(s.cmjCm)).filter((n) => n > 0);
    const bws = st.map((s) => Number(s.bodyweight)).filter((n) => n > 0);
    const load = (kind: string) => ws.filter((s) => s.kind === kind).reduce((sum, s) => sum + (Number(s.sessionRpe) || 0) * (s.durationMin ?? 0), 0);
    const cmj = r1(mean(cmjs));
    return {
      week: w,
      phase: phaseOf(w),
      reached: weekStartDate(startDate, w) <= today,
      sessionsDone: st.filter((s) => s.status === "completed" || doneSessions.has(s.id)).length,
      sessionsPlanned: codes.length,
      setsDone: sets.filter((s) => s.done && work(s)).length,
      setsPlanned: def.exercises.filter((e) => e.week === w && e.type !== "Warm-up").reduce((sum, e) => sum + e.sets, 0),
      tonnage: Math.round(tonnage(sets)),
      contactsDone: contactsDone(sets, program),
      contactsPlanned: def.exercises.filter((e) => e.week === w).reduce((sum, e) => sum + e.sets * e.contactsPerSet, 0),
      avgRpe: r1(mean(rpes)),
      strengthLoad: load("strength"),
      matSessions: ws.filter((s) => s.kind === "mat").length,
      matLoad: load("mat"),
      conditioning: ws.filter((s) => s.kind === "conditioning").length,
      cmj,
      cmjVsBaselinePct: cmj != null && cmjBaseline ? r1(((cmj - cmjBaseline) / cmjBaseline) * 100) : null,
      bodyweight: r1(mean(bws)),
      green: st.filter((s) => s.readiness === "green").length,
      amber: st.filter((s) => s.readiness === "amber").length,
      red: st.filter((s) => s.readiness === "red").length,
    };
  });

  // ── Every loaded exercise: first vs last time
  type Occ = { week: number; sets: LoggedSet[] };
  const byName = new Map<string, { type: string; swappedFor: Set<string>; occ: Map<number, Occ> }>();
  for (const s of logged) {
    const sess = sessionById.get(s.sessionId);
    if (!sess || sess.kind !== "strength" || !s.done) continue;
    const plan = exByKey.get(s.exerciseKey);
    if (plan && (plan.type === "Warm-up" || plan.type === "Jump")) continue;
    const entry = byName.get(s.exerciseName) ?? { type: plan?.type ?? "Accessory", swappedFor: new Set<string>(), occ: new Map() };
    if (plan && plan.name !== s.exerciseName) entry.swappedFor.add(plan.name);
    const o = entry.occ.get(sess.week) ?? { week: sess.week, sets: [] };
    o.sets.push(s);
    entry.occ.set(sess.week, o);
    byName.set(s.exerciseName, entry);
  }
  const kindOf = (name: string): LiftKind => {
    const l = program.liftFor(name);
    if (l) return l.kind;
    return /pull.?ups?|chin.?ups?|\bdips?\b/i.test(name) ? "bodyweight" : "strength";
  };
  const best = (name: string, sets: LoggedSet[]) => {
    let b: number | null = null;
    for (const s of sets) {
      const e = estimateE1rm(kindOf(name), s, bwFallback);
      if (e != null && (b == null || e > b)) b = floorHalf(e);
    }
    return b;
  };
  const exercises = [...byName.entries()]
    .map(([name, v]) => {
      const occ = [...v.occ.values()].sort((a, b) => a.week - b.week);
      const first = occ[0];
      const last = occ[occ.length - 1];
      const fE = best(name, first.sets);
      const lE = best(name, last.sets);
      const withE = occ.filter((o) => best(name, o.sets) != null).length;
      const { pct, verdict } = fE != null && lE != null ? verdictOf(fE, lE, withE) : { pct: null, verdict: "No data" as Verdict };
      const t = (o: Occ) => {
        const top = topSet(o.sets);
        return `W${o.week} ${top ? setText(top) : `${o.sets.length} sets`}`;
      };
      return {
        name,
        type: v.type,
        swappedFor: [...v.swappedFor].join("; "),
        weeks: occ.map((o) => `W${o.week}`).join(" "),
        first: t(first),
        firstE1rm: fE,
        last: occ.length > 1 ? t(last) : "—",
        lastE1rm: occ.length > 1 ? lE : null,
        changePct: occ.length > 1 ? pct : null,
        verdict: occ.length > 1 ? verdict : ("Only 1 week" as Verdict),
      };
    })
    .sort((a, b) => order(a.type) - order(b.type) || a.name.localeCompare(b.name));

  // ── Notes and swaps
  const noteRows = [
    ...notes.map((n) => {
      const planned = exByKey.get(n.exerciseKey)?.name ?? n.exerciseKey;
      return { week: n.week, day: n.day ?? "", exercise: swapOf.get(`${n.sessionId}|${n.exerciseKey}`) ?? planned, kind: "Note", text: n.note };
    }),
    ...swaps.map((x) => ({ week: x.week, day: x.day ?? "", exercise: x.exerciseName, kind: "Swap", text: `Planned ${exByKey.get(x.exerciseKey)?.name ?? x.exerciseKey} → did ${x.exerciseName}` })),
    ...sessions
      .filter((s) => s.notes)
      .map((s) => ({ week: s.week, day: s.kind === "strength" ? (s.day ?? "") : s.kind === "mat" ? "Mat" : "Conditioning", exercise: "", kind: "Session note", text: s.notes! })),
  ].sort((a, b) => a.week - b.week || a.day.localeCompare(b.day));

  // ── Raw logs
  const setLog = [...setRows]
    .sort((a, b) => a.date.localeCompare(b.date) || a.exerciseKey.localeCompare(b.exerciseKey, undefined, { numeric: true }) || a.setNumber - b.setNumber)
    .map((s) => {
      const plan = exByKey.get(s.exerciseKey);
      return [s.date, s.week, s.day ?? "", plan?.order ?? "", plan?.name ?? s.exerciseKey, s.exerciseName, s.setNumber, num(s.weightKg), s.reps ?? "", num(s.rpe), s.done ? "yes" : "no"];
    });
  const sessionLog = [...sessions]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => [
      s.date,
      s.week,
      s.kind,
      s.kind === "strength" ? (s.day ?? "") : (s.protocol ?? s.day ?? ""),
      s.status,
      s.readiness ?? "",
      num(s.cmjCm),
      num(s.bodyweight),
      s.durationMin,
      num(s.sessionRpe),
      s.sessionRpe && s.durationMin ? Number(s.sessionRpe) * s.durationMin : null,
      s.avgHr,
      s.maxHr,
      s.trimp,
      s.notes ?? "",
    ]);

  // ── Headline numbers
  const plannedToDate = def.weeks
    ? Array.from({ length: def.weeks }, (_, i) => i + 1).flatMap((w) =>
        [...new Set(def.exercises.filter((e) => e.week === w).map((e) => e.session))].filter((c) => plannedDate(w, c) <= today),
      ).length
    : 0;
  const done = weekly.reduce((s, w) => s + w.sessionsDone, 0);
  const allRpe = strength.map((s) => Number(s.sessionRpe)).filter((n) => n > 0);
  const bwAll = strength.filter((s) => Number(s.bodyweight) > 0).map((s) => Number(s.bodyweight));
  const improved = lifts.filter((l) => l.verdict === "Improved").length;
  const measured = lifts.filter((l) => l.verdict === "Improved" || l.verdict === "Maintained" || l.verdict === "Dropped").length;
  const summary = [
    { label: "Program", value: def.name },
    { label: "Dates", value: `${prettyDate(startDate)} – ${prettyDate(endDate)} (${def.weeks} weeks)` },
    { label: "Status", value: finished ? "Finished" : `Week ${currentWeek} of ${def.weeks} (in progress)` },
    { label: "Strength sessions", value: `${done} done of ${plannedToDate} planned so far (${plannedToDate ? Math.round((done / plannedToDate) * 100) : 0} %)` },
    { label: "Lifts improved", value: measured ? `${improved} of ${measured} with 2+ weeks of data (e1RM ≥ +${NOISE} %)` : "Not enough data yet" },
    { label: "Avg session RPE", value: allRpe.length ? String(r1(mean(allRpe))) : "—" },
    {
      label: "CMJ",
      value: cmjReadings.length
        ? `baseline ${r1(cmjBaseline)} cm → last ${cmjReadings[cmjReadings.length - 1]} cm (${cmjBaseline ? r1(((cmjReadings[cmjReadings.length - 1] - cmjBaseline) / cmjBaseline) * 100) : 0} %)`
        : "—",
    },
    { label: "Bodyweight", value: bwAll.length ? `${bwAll[0]} → ${bwAll[bwAll.length - 1]} kg` : settings.bodyweight ? `${settings.bodyweight} kg (Settings)` : "—" },
    { label: "Mat sessions", value: String(sessions.filter((s) => s.kind === "mat").length) },
    { label: "Conditioning sessions", value: String(sessions.filter((s) => s.kind === "conditioning").length) },
    { label: "Swaps", value: String(swaps.length) },
  ];

  return {
    program: def.name,
    exportedOn: today,
    startDate,
    endDate,
    weeks: def.weeks,
    currentWeek,
    status: finished ? "Finished" : "In progress",
    summary,
    lifts,
    standards,
    weekly,
    exercises,
    notes: noteRows,
    setLog,
    sessionLog,
  };
}

const TYPE_ORDER = ["Weightlifting", "Main", "Power", "Accessory"];
const order = (t: string) => (TYPE_ORDER.indexOf(t) + 1 || 9);

