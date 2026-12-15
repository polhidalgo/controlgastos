import { notFound } from "next/navigation";
import { getAllSwaps, getLastPerformance, getPlannedSession, getSessionLogs, getSettings } from "@/lib/data";
import { DAY_INFO, exerciseCatalog, getDayExercises, getWeekMeta, plannedContacts, targetLoad, TOTAL_WEEKS, type StrengthDay } from "@/lib/program";
import { exerciseByKey } from "@/lib/metrics";
import { cleanNum } from "@/lib/metrics";
import SessionLogger, { type SetState } from "./SessionLogger";
import Segmented from "@/app/components/Segmented";
import { PageHeader } from "@/app/components/ui";

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ week: string; day: string }> }) {
  const { week: w, day: d } = await params;
  const week = Number(w);
  const day = d.toUpperCase() as StrengthDay;
  if (!Number.isInteger(week) || week < 1 || week > TOTAL_WEEKS || !["A", "B", "C"].includes(day)) notFound();

  const session = await getPlannedSession("strength", week, day);
  const exercises = getDayExercises(week, day);
  // 1RMs as they stood before this session, so today's own sets don't shift today's targets.
  const [settings, logs, lastPerf, allSwaps] = await Promise.all([
    getSettings({ excludeSessionId: session?.id }),
    session ? getSessionLogs(session.id) : Promise.resolve({ sets: [], notes: [], swaps: [] }),
    // Every name ever logged: a slot can be swapped on the phone for any exercise, even offline.
    getLastPerformance("all", session?.id),
    getAllSwaps(),
  ]);
  const swapHistory = allSwaps
    .filter((x) => x.sessionId !== session?.id)
    .map((x) => ({ plannedName: exerciseByKey(x.exerciseKey)?.name ?? "", exerciseName: x.exerciseName }));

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
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/program", label: "Program" }}
        title={`Day ${day}`}
        badge={`Week ${week}`}
        lead={`${getWeekMeta(week)?.meso} · ${DAY_INFO[day].focus}`}
        right={
          <Segmented
            size="lg"
            active={day}
            items={(["A", "B", "C"] as StrengthDay[]).map((x) => ({ key: x, label: x, href: `/session/${week}/${x}` }))}
          />
        }
      />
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
        oneRms={settings.oneRms}
        initialSwaps={Object.fromEntries(logs.swaps.map((x) => [x.exerciseKey, x.exerciseName]))}
        catalog={exerciseCatalog()}
        swapHistory={swapHistory}
      />
    </div>
  );
}
