import Link from "next/link";
import { getAllSessions, getAllSetLogs, getSettings } from "@/lib/data";
import { fmtOneRm, sourceText } from "@/lib/one-rm";
import { standardResults } from "@/lib/program-format/standards";
import { getActiveProgram } from "@/lib/active-program";
import StandardsList from "../components/StandardsList";
import { prettyDate } from "@/lib/dates";
import { cleanNum, contactsDone, exerciseEstimate, sessionLoad,weeklyPlan, tonnage, type LoggedSet } from "@/lib/metrics";
import { isMainLift, possessive } from "@/lib/program-model";
import { Art, PageHeader, sessionStyle, type ArtName } from "../components/ui";
import ProgressCharts, { type LiftSeries, type WeekPoint, type SessionPoint } from "./ProgressCharts";

export const dynamic = "force-dynamic";

export default async function ProgressPage() {
  const [sessions, setRows, settings, program] = await Promise.all([getAllSessions(), getAllSetLogs(), getSettings(), getActiveProgram()]);
  const W = program.weeks;
  const strength = sessions.filter((s) => s.kind === "strength");
  const logged: (LoggedSet & { sessionId: string })[] = setRows.map((s) => ({
    sessionId: s.sessionId,
    exerciseKey: s.exerciseKey,
    exerciseName: s.exerciseName,
    weightKg: s.weightKg == null ? null : Number(s.weightKg),
    reps: s.reps,
    rpe: s.rpe == null ? null : Number(s.rpe),
    done: s.done,
  }));

  const bySession = new Map<string,typeof logged>();
  for (const log of logged) {
    if (!log.done) continue;
    if (!bySession.has(log.sessionId)) bySession.set(log.sessionId,[]);
    bySession.get(log.sessionId)!.push(log);
  }

  // e1RM per main lift, best set per session
  const lifts = new Map<string, LiftSeries>();
  for (const s of [...strength].reverse()) {
    const best = new Map<string, { e: number; top: string }>();
    for (const l of bySession.get(s.id) ?? []) {
      const ex = program.exerciseOfSet(l);
      if ((!ex || !isMainLift(ex)) && !program.liftFor(l.exerciseName)) continue;
      const est = exerciseEstimate(program,l,s.bodyweight==null?settings.bodyweight:Number(s.bodyweight));
      if (est != null && est > (best.get(l.exerciseName)?.e ?? -Infinity)) {
        best.set(l.exerciseName, { e: est, top: `${l.weightKg ?? 0} ${program.liftFor(l.exerciseName)?.unit ?? "kg"} × ${l.reps}${l.rpe != null ? ` @ RPE ${l.rpe}` : ""}` });
      }
    }
    for (const [name, b] of best) {
      const series = lifts.get(name) ?? { name, points: [] };
      series.points.push({ label: `W${s.week} ${s.day}`, date: prettyDate(s.date), e1rm: b.e, top: b.top });
      lifts.set(name, series);
    }
  }

  // Weekly load and contacts
  const weeks: WeekPoint[] = Array.from({ length: W }, (_, i) => program.weekMeta(i + 1)!).map((w) => {
    const ws = sessions.filter((s) => s.week === w.week);
    const load = (kind: string) =>
      ws.filter((s) => s.kind === kind).reduce((sum, s) => sum + sessionLoad(s), 0);
    const weekSets = ws.filter(s=>s.kind==="strength").flatMap(s=>bySession.get(s.id)??[]);
    return {
      label: `W${w.week}`,
      strength: load("strength"),
      mat: load("mat"),
      conditioning: load("conditioning"),
      contactsDone: contactsDone(weekSets, program),
      contactsPlanned: weeklyPlan(program,w.week,ws).contacts,
      tonnage: Math.round(tonnage(weekSets)),
    };
  });

  const perSession: SessionPoint[] = [...strength]
    .reverse()
    .map((s) => ({
      label: `W${s.week} ${s.day}`,
      date: prettyDate(s.date),
      cmj: s.cmjCm ? Number(s.cmjCm) : null,
      bodyweight: s.bodyweight ? Number(s.bodyweight) : null,
      readiness: s.readiness,
    }));

  const completed = strength.filter((s) => s.status === "completed").length;
  const rpes = strength.map((s) => Number(s.sessionRpe)).filter((n) => n > 0);
  const avgRpe = rpes.length ? (rpes.reduce((a, b) => a + b, 0) / rpes.length).toFixed(1) : "–";
  const totalContacts = weeks.reduce((s, w) => s + w.contactsDone, 0);
  const totalTonnes = Math.round(weeks.reduce((s, w) => s + w.tonnage, 0) / 100) / 10;
  const plannedStrength = Array.from({ length: W }, (_, i) => program.codes.filter((d) => program.dayExercises(i + 1, d).length).length).reduce((a, b) => a + b, 0);
  const by = program.def.standardsBy.trim();

  return (
    <div className="space-y-7">
      <PageHeader
        title="Progress"
        badge={`📈 ${W} weeks`}
        lead={`Everything logged across the block — strength, load, ${program.hasContacts ? "jumps " : ""}and readiness.`}
      />

      <div className="grid grid-cols-3 gap-2.5 md:gap-5 stagger">
        <Stat label="Strength sessions" value={String(completed)} unit={`/${plannedStrength}`} art="kettlebell" />
        <Stat label="Avg session RPE" value={avgRpe} unit="/10" art="sphere" featured />
        {program.hasContacts ? (
          <Stat label="Jump contacts" value={String(totalContacts)} unit="total" art="box" />
        ) : (
          <Stat label="Tonnage" value={String(totalTonnes)} unit="t" art="box" />
        )}
      </div>

      <section className="card p-5 md:p-6">
        <div className="flex items-center justify-between gap-3 mb-1">
          <h2 className="text-xl font-extrabold tracking-tight">1RM &amp; standards</h2>
          <Link href="/settings" className="pill !py-1.5 !px-3.5 text-xs min-h-9">Edit</Link>
        </div>
        <p className="text-sm mb-3" style={{ color: "var(--muted)" }}>Raised by your sets, never lowered on their own.</p>
        <ul className="grid md:grid-cols-2 md:gap-x-8 divide-y md:divide-y-0" style={{ borderColor: "var(--border)" }}>
          {program.lifts.map((l) => {
            const info = settings.oneRmInfo[l.key];
            return (
              <li key={l.key} className="py-2.5 text-sm" style={{ borderColor: "var(--border)" }}>
                <div className="flex justify-between gap-3">
                  <span className="font-semibold">{l.name}</span>
                  <span className="font-extrabold tabular-nums shrink-0">{fmtOneRm(l.unit, info.value)}</span>
                </div>
                {info.source === "auto" && info.auto && (
                  <p className="text-xs mt-0.5 font-semibold" style={{ color: "#0b7a4f" }}>↑ {sourceText(info.auto)}</p>
                )}
              </li>
            );
          })}
        </ul>
        {program.def.standards.length > 0 && (
          <>
            <h3 className="font-extrabold mt-5 mb-3">{by ? `${possessive(by)} standards` : "Strength standards"}</h3>
            <StandardsList rows={standardResults(program.def.standards, program.def.lifts, settings.oneRms, settings.bodyweight)} />
          </>
        )}
      </section>

      <ProgressCharts lifts={[...lifts.values()]} weeks={weeks} sessions={perSession} showContacts={program.hasContacts} />

      <section className="card p-5 md:p-6">
        <h2 className="text-xl font-extrabold tracking-tight mb-2">Session log</h2>
        {sessions.length === 0 && <p className="text-sm" style={{ color: "var(--muted)" }}>Nothing logged yet.</p>}
        <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
          {sessions.map((s) => {
            const href =
              s.kind === "strength" ? `/session/${s.week}/${s.day}` : s.kind === "conditioning" ? `/conditioning/${s.week}` : `/mat?id=${s.id}`;
            const title =
              (s.kind === "strength" ? (program.session(s.day ?? "")?.name ?? `Day ${s.day}`) : s.kind === "conditioning" ? `Conditioning (${s.day})` : s.protocol ?? "Mat") +
              (s.source ? " ⌚" : "");
            return (
              <li key={s.id} style={{ borderColor: "var(--border)" }}>
                <Link href={href} className="group flex items-center justify-between gap-3 py-3 text-sm">
                  <span className="flex items-center gap-3 min-w-0">
                    <Art name={s.kind === "strength" ? sessionStyle(s.day ?? "A", program.codes.indexOf(s.day ?? "A")).art : s.kind === "conditioning" ? "coil" : "medball"} className="w-9 h-9 object-contain shrink-0 transition-transform group-hover:-rotate-12 group-hover:scale-110" />
                    <span className="min-w-0">
                      <b className="block truncate">{title}</b>
                      <span className="block text-xs truncate" style={{ color: "var(--muted)" }}>W{s.week} · {prettyDate(s.date)}</span>
                    </span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0 text-xs font-bold">
                    <span style={{ color: "var(--muted)" }}>
                      {s.sessionRpe ? `RPE ${cleanNum(s.sessionRpe)}` : ""}
                      {s.durationMin ? ` · ${s.durationMin}′` : ""}
                    </span>
                    {s.status === "completed" ? (
                      <span className="badge-new" style={{ background: "var(--ink)" }}>Done</span>
                    ) : (
                      <span className="badge-yellow">Open</span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Stat({ label, value, unit, art, featured }: { label: string; value: string; unit: string; art: ArtName; featured?: boolean }) {
  return (
    <div className={`card card-hover p-3.5 md:p-6 relative overflow-hidden ${featured ? "card-featured" : ""}`}>
      {/* On a phone the tile is too narrow to share with the 3D object, so it only shows from md up. */}
      <Art name={art} className="hidden md:block absolute -right-3 -top-3 w-24 opacity-90 rotate-12" />
      <p className="text-xs md:text-sm font-bold relative" style={{ color: "var(--muted)" }}>{label}</p>
      <p className="mt-3 md:mt-6 relative">
        <span className="text-3xl md:text-5xl font-extrabold tabular-nums tracking-tight">{value}</span>
        <span className="text-xs md:text-sm font-bold"> {unit}</span>
      </p>
    </div>
  );
}
