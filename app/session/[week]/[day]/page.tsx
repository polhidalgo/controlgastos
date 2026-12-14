import Link from "next/link";
import { notFound } from "next/navigation";
import { getLastPerformance, getPlannedSession, getSessionLogs, getSettings } from "@/lib/data";
import { DAY_INFO, getDayExercises, getWeekMeta, plannedContacts, targetLoad, TOTAL_WEEKS, type StrengthDay } from "@/lib/program";
import { cleanNum } from "@/lib/metrics";
import SessionLogger, { type SetState } from "./SessionLogger";

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ week: string; day: string }> }) {
  const { week: w, day: d } = await params;
  const week = Number(w);
  const day = d.toUpperCase() as StrengthDay;
  if (!Number.isInteger(week) || week < 1 || week > TOTAL_WEEKS || !["A", "B", "C"].includes(day)) notFound();

  const settings = await getSettings();
  const session = await getPlannedSession("strength", week, day);
  const exercises = getDayExercises(week, day);
  const [logs, lastPerf] = await Promise.all([
    session ? getSessionLogs(session.id) : Promise.resolve({ sets: [], notes: [] }),
    getLastPerformance([...new Set(exercises.map((e) => e.name))], session?.id),
  ]);

  const sets: Record<string, SetState> = {};
  for (const s of logs.sets) {
    sets[`${s.exerciseKey}#${s.setNumber}`] = {
      weightKg: cleanNum(s.weightKg) ?? "",
      reps: s.reps ?? "",
      rpe: cleanNum(s.rpe) ?? "",
      done: s.done,
    };
  }
  const notes = Object.fromEntries(logs.notes.map((n) => [n.exerciseKey, n.note]));
  const targets = Object.fromEntries(exercises.map((e) => [e.key, targetLoad(e, settings.oneRms)]));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link href="/program" className="text-sm" style={{ color: "var(--muted)" }}>← Program</Link>
        <div className="flex gap-2 text-sm">
          {(["A", "B", "C"] as StrengthDay[]).map((x) => (
            <Link
              key={x}
              href={`/session/${week}/${x}`}
              className="px-2.5 py-1 rounded-lg font-semibold"
              style={x === day ? { background: "var(--accent)", color: "#fff" } : { background: "var(--surface-2)", color: "var(--muted)" }}
            >
              {x}
            </Link>
          ))}
        </div>
      </div>
      <div>
        <h1 className="text-2xl font-bold">Week {week} · Day {day}</h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
          {getWeekMeta(week)?.meso} · {DAY_INFO[day].focus}
        </p>
      </div>
      <SessionLogger
        week={week}
        day={day}
        exercises={exercises}
        targets={targets}
        plannedContacts={plannedContacts(week, day)}
        session={
          session
            ? {
                id: session.id,
                status: session.status,
                readiness: session.readiness,
                cmjCm: cleanNum(session.cmjCm),
                bodyweight: cleanNum(session.bodyweight),
                sessionRpe: cleanNum(session.sessionRpe),
                durationMin: session.durationMin,
                notes: session.notes,
                createdAt: session.createdAt.toISOString(),
              }
            : null
        }
        defaultBodyweight={settings.bodyweight}
        initialSets={sets}
        initialNotes={notes}
        lastPerf={lastPerf}
      />
    </div>
  );
}
