import Link from "next/link";
import { getAllSessions, getAllSetLogs } from "@/lib/data";
import { prettyDate } from "@/lib/dates";
import { cleanNum, contactsDone, e1rm, exerciseByKey, repCount, tonnage, type LoggedSet } from "@/lib/metrics";
import { isMainLift, TOTAL_WEEKS, WEEKS } from "@/lib/program";
import ProgressCharts, { type LiftSeries, type WeekPoint, type SessionPoint } from "./ProgressCharts";

export const dynamic = "force-dynamic";

export default async function ProgressPage() {
  const [sessions, setRows] = await Promise.all([getAllSessions(), getAllSetLogs()]);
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

  // e1RM per main lift, best set per session
  const lifts = new Map<string, LiftSeries>();
  for (const s of [...strength].reverse()) {
    const best = new Map<string, { e: number; top: string }>();
    for (const l of logged.filter((x) => x.sessionId === s.id && x.done)) {
      const ex = exerciseByKey(l.exerciseKey);
      if (!ex || !isMainLift(ex)) continue;
      const est = e1rm(l.weightKg, repCount(l.reps), l.rpe);
      if (est && est > (best.get(l.exerciseName)?.e ?? 0)) {
        best.set(l.exerciseName, { e: est, top: `${l.weightKg} kg × ${l.reps}${l.rpe != null ? ` @ RPE ${l.rpe}` : ""}` });
      }
    }
    for (const [name, b] of best) {
      const series = lifts.get(name) ?? { name, points: [] };
      series.points.push({ label: `W${s.week} ${s.day}`, date: prettyDate(s.date), e1rm: b.e, top: b.top });
      lifts.set(name, series);
    }
  }

  // Weekly load and contacts
  const weeks: WeekPoint[] = WEEKS.map((w) => {
    const ws = sessions.filter((s) => s.week === w.week);
    const load = (kind: string) =>
      ws.filter((s) => s.kind === kind).reduce((sum, s) => sum + (Number(s.sessionRpe) || 0) * (s.durationMin ?? 0), 0);
    const ids = new Set(ws.filter((s) => s.kind === "strength").map((s) => s.id));
    const weekSets = logged.filter((l) => ids.has(l.sessionId));
    return {
      label: `W${w.week}`,
      strength: load("strength"),
      mat: load("mat"),
      conditioning: load("conditioning"),
      contactsDone: contactsDone(weekSets),
      contactsPlanned: w.contacts.total,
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

  return (
    <div className="space-y-4 animate-slide-up">
      <div>
        <h1 className="text-2xl font-bold">Progress</h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>Everything logged across the 8 weeks</p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Strength sessions" value={`${completed}/${TOTAL_WEEKS * 3}`} />
        <Stat label="Avg session RPE" value={avgRpe} />
        <Stat label="Jump contacts" value={String(totalContacts)} />
      </div>

      <ProgressCharts lifts={[...lifts.values()]} weeks={weeks} sessions={perSession} />

      <section className="card p-4">
        <h2 className="font-bold mb-2">Session log</h2>
        {sessions.length === 0 && <p className="text-sm" style={{ color: "var(--muted)" }}>Nothing logged yet.</p>}
        <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
          {sessions.map((s) => {
            const href =
              s.kind === "strength" ? `/session/${s.week}/${s.day}` : s.kind === "conditioning" ? `/conditioning/${s.week}` : `/mat?id=${s.id}`;
            const title =
              s.kind === "strength" ? `Day ${s.day}` : s.kind === "conditioning" ? `Conditioning (${s.day})` : s.protocol ?? "Mat";
            return (
              <li key={s.id} style={{ borderColor: "var(--border)" }}>
                <Link href={href} className="flex items-center justify-between py-2.5 text-sm">
                  <span>
                    <b>{title}</b>
                    <span style={{ color: "var(--muted)" }}> · W{s.week} · {prettyDate(s.date)}</span>
                  </span>
                  <span className="text-xs" style={{ color: s.status === "completed" ? "var(--green)" : "var(--amber)" }}>
                    {s.sessionRpe ? `RPE ${cleanNum(s.sessionRpe)}` : ""}
                    {s.durationMin ? ` · ${s.durationMin}′` : ""} {s.status === "completed" ? "✓" : "●"}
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-3">
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="text-[11px] mt-0.5" style={{ color: "var(--muted)" }}>{label}</p>
    </div>
  );
}
