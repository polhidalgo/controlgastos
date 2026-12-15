import "server-only";
import { db } from "@/db";
import { weeklyReviews } from "@/db/schema";
import { getAllExerciseNotes, getAllSessions, getAllSetLogs, getAllSwaps, getReview, getSettings } from "./data";
import { fmtOneRm, ONE_RM_KEYS, ONE_RM_LIFTS, oneRmKeyFor, sourceText, standardsProgress } from "./one-rm";
import { DAY_OFFSET, prettyDate, todayISO, weekDayDate, weekStartDate } from "./dates";
import { completeWithFallback } from "./groq";
import { hardMinutes } from "./fit-import";
import { cmjBlock, exerciseContext, indexOccurrences } from "./review-history";
import { cleanNum, contactsDone, e1rm, exerciseByKey, fmtKg, repCount, tonnage, type LoggedSet } from "./metrics";
import {
  getConditioningWeek,
  getDayExercises,
  getWeekMeta,
  isMainLift,
  plannedContacts,
  targetLoad,
  TOTAL_WEEKS,
  tracksLoad,
  WARMUP_BLOCK,
  type OneRmKey,
  type StrengthDay,
} from "./program";

const SYSTEM_PROMPT = `You are an experienced strength & conditioning coach for an advanced grappler (No-Gi/BJJ and wrestling) who is running an 8-week S&C block built on Charles Allan Price's method: 3 full-body sessions a week (Day A Mon, Day B Wed, Day C Fri), 1 conditioning session (Sat) plus an optional one, and his own mat training on the other days. Mesocycles: M1 base strength (weeks 1–3), M2 max strength (4–6), M3 power & speed (7–8).

Program rules you must apply:
- Almost all sets at RPE 7–9. The % of 1RM is only a guide; when RPE and % disagree, RPE wins.
- Progression: if the last set was only "slightly hard" (about RPE 7 or less), add 2.5–3 kg next session; otherwise repeat the load.
- Daily traffic light from the 3-min nasal warm-up: green = normal; amber = drop 1 set from main lifts and jumps; red = technique weightlifting + accessories only.
- Jumps: stop a set when technique drops; if CMJ falls for several sessions in a row, cut contacts.
- Grip and neck work always last. Conditioning after lifting or on another day, no finishers; if the mat week was hard, the optional conditioning becomes rest.
- Sessions should last 60–70 min; if short on time, accessories go to 1–2 sets.
- Mat and conditioning sessions imported from his Amazfit (Zepp) include heart rate: zones are % of his max HR (Z4–Z5 = ≥ 80 %) and TRIMP is Edwards' (minutes × zone). Use them to judge real intensity against the RPE he gave and against the planned energy system, and say when they disagree.

How to use the history in the data:
- Under each exercise, "previous:" lists the last times he did the same exercise (most recent first) and "vs W…:" compares this week with the last time. Compare like with like: e1RM already normalises reps and RPE, so use it across different rep schemes. Prescriptions change between mesocycles (weeks 4 and 7) and within them (reps go down, RPE up), so a different load for a different rep target, or a new exercise, is not a regression by itself. An e1RM change within about ±2–3 % is noise.
- Call out clear regressions (e1RM down ≥ 3 %, or the same load and reps at a higher RPE) and new bests, and say whether the progression rule was applied ("rule:" lines). When something went down, look for a reason in the notes, the traffic light, the CMJ and the mat load before it.
- CMJ: compare each reading with the baseline and with last week. One reading per session carries about ±5 % noise, so don't over-read a single drop; act on the FATIGUE FLAG (two readings ≥ 5 % under baseline, or three falling in a row) with the jump rule, and relate it to the mat load in the 48 h before.
- 1RMs: this week's % targets come from the 1RMs in force when the week started. A 1RM rises on its own when a done set estimates higher and never drops by itself. In "Strength & weightlifting" mention any 1RM raised this week and where he stands on Charles' standards (goals, not requirements; never push loads beyond the plan to chase them).
- "SWAPPED: planned X → did Y" means he chose a substitute with the ⇄ Swap button (allowed): the slot counts as done for compliance, the logged sets and the history lines ("previous:", "vs W…:") belong to Y, so judge Y against Y and never against X's history or % target. Mention the swap and, for next week, keep or drop it as fits the plan.
- Notes ("note:", "earlier notes:", session notes) are the athlete's own words and are true. They can record a substitution (then the logged sets belong to the substitute exercise — compare accordingly), loads he didn't type into the sets (e.g. "2x30kg DB"), pain, technique or equipment. Use them in the analysis, flag issues that repeat across weeks, and answer each note of this week.

Write a detailed weekly analysis in English, in Markdown, using exactly these sections:
## Summary
## Compliance
## Strength & weightlifting
## Jumps & power
## Conditioning & mat load
## Readiness & fatigue
## Your notes
## Next week

Guidelines:
- Use only the data provided. If something wasn't logged, say so briefly instead of guessing.
- Sessions marked "still to come" haven't happened yet: they are not missed and don't count against compliance (compliance = what was done out of what was planned up to today). Jump contacts are planned per day; compare each day with its own target.
- Quote notes faithfully and don't attribute to a note anything it doesn't say.
- Stay inside the program: never add exercises, sets or jump contacts beyond the plan (the planned contacts are a ceiling). Your levers are the program's own: load (repeat / +2.5–3 kg / reduce), dropping sets or contacts, swapping optional conditioning for rest, and substitutions he already chose.
- Give kg only where there is data (a logged load or a ≈kg target in the plan). If a lift has neither, write "work up by RPE" — never estimate a % of a 1RM that isn't set.
- Headings must be plain Markdown "## " lines exactly as listed, never bold.
- Be specific: for each main lift and weightlifting movement, compare the logged loads and RPE with the prescription and with previous weeks (e1RM %, top set, rule applied or not), and give exact kg for next week's main lifts (round to 2.5 kg).
- In "Jumps & power", read the CMJ trend against baseline and last week. In "Your notes", answer every item of "Notes this week" in its own bullet, in the same order (what it means and what to do); if there are none, say so in one line.
- In "Next week", list concrete actions as bullets (loads, sets to keep or cut, contacts, conditioning choice, anything to watch).
- Use bullet points and short paragraphs; no tables. Around 600–900 words.
- Do not give nutrition, calorie, macro or weight-cut advice — the athlete works with a nutritionist.`;

type SetRow = Awaited<ReturnType<typeof getAllSetLogs>>[number];
const toLogged = (s: SetRow): LoggedSet => ({
  exerciseKey: s.exerciseKey,
  exerciseName: s.exerciseName,
  weightKg: s.weightKg == null ? null : Number(s.weightKg),
  reps: s.reps,
  rpe: s.rpe == null ? null : Number(s.rpe),
  done: s.done,
});

/** "72.5×6@7, 72.5×6@7.5" with identical consecutive sets collapsed: "3× 72.5×6@7". */
function formatSets(sets: LoggedSet[]): string {
  const parts: { text: string; n: number }[] = [];
  for (const s of sets) {
    const w = s.weightKg != null ? `${fmtKg(s.weightKg)}kg×` : "";
    const text = `${w}${s.reps ?? "?"}${s.rpe != null ? `@${s.rpe}` : ""}`;
    const last = parts[parts.length - 1];
    if (last && last.text === text) last.n++;
    else parts.push({ text, n: 1 });
  }
  return parts.map((p) => (p.n > 1 ? `${p.n}× ${p.text}` : p.text)).join(", ");
}

/** Heart-rate extras of a Zepp-imported session: time ≥ 80 % max HR, TRIMP, training effect. */
function hrDetail(s: { source: string | null; hrZones: number[] | null; trimp: number | null; trainingEffect: string | null; anaerobicEffect: string | null }) {
  if (!s.source) return "";
  const parts = [
    s.hrZones ? `${hardMinutes(s.hrZones)} min in Z4–Z5, ${Math.round((s.hrZones[0] ?? 0) / 60)} min below Z1` : null,
    s.trimp != null ? `TRIMP ${s.trimp}` : null,
    s.trainingEffect != null ? `training effect ${Number(s.trainingEffect)} aerobic / ${s.anaerobicEffect != null ? Number(s.anaerobicEffect) : "?"} anaerobic` : null,
  ].filter(Boolean);
  return parts.length ? ` · ${parts.join(" · ")} (Zepp heart rate)` : "";
}

/** Builds the compact text the agent reads for one program week. */
export async function buildWeekSummary(week: number): Promise<string> {
  // 1RMs in force when the week started (they set this week's % targets) and at its end.
  const [settings, endOfWeek, allSessions, allSets, allNotes, prevReview, allSwaps] = await Promise.all([
    getSettings({ beforeWeek: week }),
    getSettings({ untilWeek: week }),
    getAllSessions(),
    getAllSetLogs(),
    getAllExerciseNotes(),
    week > 1 ? getReview(week - 1) : Promise.resolve(undefined),
    getAllSwaps(),
  ]);
  // ⇄ Swap: what was really done in each planned slot.
  const swapOf = new Map(allSwaps.map((x) => [`${x.sessionId}|${x.exerciseKey}`, x.exerciseName]));
  const nameOf = (sessionId: string, key: string) => swapOf.get(`${sessionId}|${key}`) ?? exerciseByKey(key)?.name ?? key;
  // Only what happened up to the end of this week (a re-run of an old week mustn't see the future).
  const bodyweightOf = new Map(allSessions.map((x) => [x.id, x.bodyweight != null ? Number(x.bodyweight) : settings.bodyweight]));
  const pastSets = allSets
    .filter((s) => s.week <= week)
    .map((s) => ({ ...toLogged(s), sessionId: s.sessionId, week: s.week, day: s.day, date: s.date, bodyweight: bodyweightOf.get(s.sessionId) ?? null }));
  const occurrences = indexOccurrences(pastSets);
  const notes = allNotes.filter((n) => n.week <= week);
  const meta = getWeekMeta(week);
  const cond = getConditioningWeek(week);
  const weekSessions = allSessions.filter((s) => s.week === week);
  const lines: string[] = [];

  lines.push(`# Week ${week} of ${TOTAL_WEEKS} · ${meta?.meso} · starts ${prettyDate(weekStartDate(settings.startDate, week))}`);
  const rm = (k: OneRmKey, v: number | null) => `${ONE_RM_LIFTS[k].short} ${v == null ? "not set" : fmtOneRm(k, v)}`;
  lines.push(
    `Athlete: bodyweight ${settings.bodyweight ?? "?"} kg. 1RMs in force at the start of the week (they set the % targets; they only go up — raised by a done set that estimates higher, or typed by hand): ${ONE_RM_KEYS.map((k) => rm(k, settings.oneRms[k])).join(", ")}.`,
  );
  const raised = ONE_RM_KEYS.filter((k) => {
    const end = endOfWeek.oneRmInfo[k];
    return end.value != null && end.value !== settings.oneRms[k] && end.source === "auto" && end.auto?.week === week;
  });
  lines.push(
    raised.length
      ? `1RMs raised by sets this week: ${raised.map((k) => `${ONE_RM_LIFTS[k].short} ${fmtOneRm(k, settings.oneRms[k])} → ${fmtOneRm(k, endOfWeek.oneRms[k])} (${sourceText(endOfWeek.oneRmInfo[k].auto!)})`).join("; ")}.`
      : "1RMs raised by sets this week: none.",
  );
  lines.push(
    `Charles' strength standards (goals to chase, not requirements), end of week: ${standardsProgress(endOfWeek.oneRms, endOfWeek.bodyweight)
      .map((x) => `${x.label} ${x.pct != null ? `${x.pct}% (${x.mineText} vs goal ${x.goalText})` : `no data (goal ${x.goalText ?? x.target})`}`)
      .join("; ")}.`,
  );
  lines.push(`Planned jump contacts this week: ${meta?.contacts.total} (A ${meta?.contacts.A}, B ${meta?.contacts.B}, C ${meta?.contacts.C}; drop height: ${meta?.dropHeight}).`);
  const today = todayISO();
  lines.push(`Review written on ${prettyDate(today)}. Anything planned after today hasn't happened yet.`);

  // Strength days
  let strengthLoad = 0;
  for (const day of ["A", "B", "C"] as StrengthDay[]) {
    const session = weekSessions.find((s) => s.kind === "strength" && s.day === day);
    if (!session) {
      const planned = weekDayDate(settings.startDate, week, DAY_OFFSET[day]);
      lines.push(planned > today ? `\n## Day ${day} — still to come (planned ${prettyDate(planned)})` : `\n## Day ${day} — NOT DONE`);
      continue;
    }
    const sets = allSets.filter((s) => s.sessionId === session.id).map(toLogged);
    const meta2 = [
      session.status === "completed" ? "completed" : "not finished",
      session.readiness ? `traffic light ${session.readiness}` : null,
      session.cmjCm ? `CMJ ${cleanNum(session.cmjCm)} cm` : null,
      session.bodyweight ? `BW ${cleanNum(session.bodyweight)} kg` : null,
      session.sessionRpe ? `session RPE ${cleanNum(session.sessionRpe)}` : null,
      session.durationMin ? `${session.durationMin} min` : null,
    ].filter(Boolean);
    if (session.sessionRpe && session.durationMin) strengthLoad += Number(session.sessionRpe) * session.durationMin;
    lines.push(`\n## Day ${day} — ${prettyDate(session.date)} · ${meta2.join(" · ")}`);
    if (session.notes) lines.push(`Session notes: ${session.notes}`);

    const plan = getDayExercises(week, day);
    const warmup = plan.filter((e) => e.block === WARMUP_BLOCK);
    const warmupDone = warmup.filter((e) => sets.some((s) => s.exerciseKey === e.key && s.done)).length;
    lines.push(`- Warm-up: ${warmupDone}/${warmup.length} items done`);
    for (const ex of plan.filter((e) => e.block !== WARMUP_BLOCK)) {
      const exSets = sets.filter((s) => s.exerciseKey === ex.key && s.done);
      const real = nameOf(session.id, ex.key);
      const swapped = real !== ex.name;
      // A swap keeps the slot's sets × reps × RPE; the % target only applies to an exercise on the same 1RM.
      const target = !swapped || (ex.ref && oneRmKeyFor(real) === ex.ref) ? targetLoad(ex, settings.oneRms) : null;
      const prescription = `${ex.setsLabel}×${ex.reps} @ ${ex.intensity}${target ? `, target ${target} kg` : ""}`;
      const done = exSets.length ? `done ${exSets.length}/${ex.sets}: ${formatSets(exSets)}` : "not logged";
      lines.push(
        swapped
          ? `- [${ex.block}] SWAPPED: planned ${ex.name} → did ${real} — plan ${prescription} | ${done}`
          : `- [${ex.block}] ${ex.name} — plan ${prescription} | ${done}`,
      );
      if (tracksLoad(ex) || swapped) lines.push(...exerciseContext(ex, session, occurrences, notes, nameOf));
      else {
        const note = notes.find((n) => n.sessionId === session.id && n.exerciseKey === ex.key);
        if (note) lines.push(`  note: "${note.note}"`);
      }
    }
    lines.push(
      `Day ${day} totals: jump contacts ${contactsDone(sets)}/${plannedContacts(week, day)}, tonnage ${Math.round(tonnage(sets))} kg.`,
    );
  }

  // Conditioning
  lines.push(`\n## Conditioning (${cond?.system})`);
  lines.push(`Planned: main "${cond?.main}" or alternative "${cond?.alternative}"; optional "${cond?.optional}".`);
  for (const day of ["main", "optional"]) {
    const s = weekSessions.find((x) => x.kind === "conditioning" && x.day === day);
    lines.push(
      s
        ? `- ${day}: ${prettyDate(s.date)} · "${s.protocol ?? "?"}" · ${s.durationMin ?? "?"} min · avg HR ${s.avgHr ?? "?"} · max HR ${s.maxHr ?? "?"} · RPE ${cleanNum(s.sessionRpe) ?? "?"}${hrDetail(s)}${s.notes ? ` · notes: ${s.notes}` : ""}`
        : weekDayDate(settings.startDate, week, DAY_OFFSET.COND) > today
          ? `- ${day}: still to come (planned ${prettyDate(weekDayDate(settings.startDate, week, DAY_OFFSET.COND))})`
          : `- ${day}: not done`,
    );
  }

  // Mat
  const mats = weekSessions.filter((s) => s.kind === "mat");
  const matLoad = mats.reduce((sum, s) => sum + (Number(s.sessionRpe) || 0) * (s.durationMin ?? 0), 0);
  lines.push(`\n## Mat training (${mats.length} sessions logged, load ${matLoad} AU = RPE × min)`);
  for (const s of mats) {
    lines.push(`- ${prettyDate(s.date)} · ${s.protocol ?? "mat"} · ${s.durationMin ?? "?"} min · RPE ${cleanNum(s.sessionRpe) ?? "?"}${s.avgHr ? ` · avg HR ${s.avgHr} · max HR ${s.maxHr}` : ""}${hrDetail(s)}${s.notes ? ` · ${s.notes}` : ""}`);
  }
  const matTrimp = mats.reduce((sum, s) => sum + (s.trimp ?? 0), 0);
  if (matTrimp) lines.push(`Mat TRIMP (from heart rate): ${matTrimp}.`);
  lines.push(`Strength session load: ${strengthLoad} AU.`);

  // Trends across the program
  const trend: Record<string, string[]> = {};
  for (const w of Array.from({ length: week }, (_, i) => i + 1)) {
    const byName: Record<string, number> = {};
    for (const s of allSets.filter((x) => x.week === w && x.done)) {
      const ex = exerciseByKey(s.exerciseKey);
      if (!ex || !isMainLift(ex)) continue;
      const est = e1rm(s.weightKg == null ? null : Number(s.weightKg), repCount(s.reps), s.rpe == null ? null : Number(s.rpe));
      if (est && est > (byName[s.exerciseName] ?? 0)) byName[s.exerciseName] = est;
    }
    for (const [name, v] of Object.entries(byName)) (trend[name] ??= []).push(`W${w} ${v}`);
  }
  lines.push(`\n## Best estimated 1RM per week (Epley with RPE)`);
  for (const [name, values] of Object.entries(trend)) lines.push(`- ${name}: ${values.join(", ")}`);
  if (!Object.keys(trend).length) lines.push("- no data yet");

  lines.push(...cmjBlock(allSessions, week));
  const lights = allSessions
    .filter((s) => s.kind === "strength" && s.readiness && s.week <= week)
    .reverse()
    .map((s) => `W${s.week}${s.day} ${s.readiness}`);
  lines.push(`Traffic light history: ${lights.length ? lights.join(", ") : "not logged"}`);

  // Next week's plan
  if (week < TOTAL_WEEKS) {
    lines.push(`\n## Plan for week ${week + 1} (${getWeekMeta(week + 1)?.meso}) — main lifts`);
    for (const day of ["A", "B", "C"] as StrengthDay[]) {
      for (const ex of getDayExercises(week + 1, day).filter(isMainLift)) {
        const target = targetLoad(ex, endOfWeek.oneRms);
        const swappedThisWeek = allSwaps.find((x) => x.week === week && exerciseByKey(x.exerciseKey)?.name === ex.name);
        lines.push(
          `- Day ${day}: ${ex.name} ${ex.setsLabel}×${ex.reps} @ ${ex.intensity}${target ? ` (≈${target} kg)` : ""}${swappedThisWeek ? ` (this week he swapped it for ${swappedThisWeek.exerciseName})` : ""}`,
        );
      }
    }
  }

  // Every note of the week, numbered, so none gets skipped in "Your notes".
  const weekNotes = [
    ...notes
      .filter((n) => n.week === week)
      .map((n) => {
        const planned = exerciseByKey(n.exerciseKey)?.name ?? n.exerciseKey;
        const real = nameOf(n.sessionId, n.exerciseKey);
        return `Day ${n.day} · ${real}${real !== planned ? ` (swapped for planned ${planned})` : ""}: "${n.note}"`;
      }),
    ...weekSessions
      .filter((x) => x.notes)
      .map((x) => `${x.kind === "strength" ? `Day ${x.day}` : x.kind === "mat" ? `Mat ${prettyDate(x.date)}` : `Conditioning ${x.day}`} session: "${x.notes}"`),
  ];
  lines.push(`\n## Notes this week (answer every one in "Your notes")`);
  lines.push(weekNotes.length ? weekNotes.map((n, i) => `${i + 1}. ${n}`).join("\n") : "None.");

  if (prevReview) {
    const nextIdx = prevReview.content.lastIndexOf("## Next week");
    const prevNext = (nextIdx >= 0 ? prevReview.content.slice(nextIdx) : prevReview.content.slice(-900)).slice(0, 1200);
    lines.push(`\n## Last week's recommendations (for follow-up)\n${prevNext}`);
  }

  return lines.join("\n");
}

const SECTIONS = [
  "Summary",
  "Compliance",
  "Strength & weightlifting",
  "Jumps & power",
  "Conditioning & mat load",
  "Readiness & fatigue",
  "Your notes",
  "Next week",
];

/** Models sometimes bold a heading ("**## Compliance**"), which breaks the Markdown: turn it back into "## Compliance". */
export function normalizeHeadings(text: string): string {
  return text.replace(/^[*_ \t]*(#{2,3})[ \t]*[*_]*[ \t]*(.+?)[ \t]*[*_]*[ \t]*$/gm, (_m, h: string, t: string) => `${h} ${t}`);
}

export const missingSections = (text: string) =>
  SECTIONS.filter((name) => !text.split("\n").some((line) => line.startsWith(`## ${name}`)));

/** Generates (or regenerates) the review of a program week and stores it. */
export async function generateWeeklyReview(week: number, source: "schedule" | "manual") {
  const settings = await getSettings();
  const summary = await buildWeekSummary(week);
  let { model, text } = await completeWithFallback(SYSTEM_PROMPT, summary);
  text = normalizeHeadings(text);
  if (missingSections(text).length) {
    // One retry; keep whichever answer has more of the required sections.
    const again = await completeWithFallback(SYSTEM_PROMPT, summary).catch(() => null);
    const fixed = again ? normalizeHeadings(again.text) : null;
    if (fixed && missingSections(fixed).length < missingSections(text).length) ({ model, text } = { model: again!.model, text: fixed });
  }
  const row = {
    week,
    weekStart: weekStartDate(settings.startDate, week),
    model,
    content: text,
    inputSummary: summary,
    source,
    createdAt: new Date(),
  };
  await db
    .insert(weeklyReviews)
    .values(row)
    .onConflictDoUpdate({ target: weeklyReviews.week, set: row });
  return row;
}
