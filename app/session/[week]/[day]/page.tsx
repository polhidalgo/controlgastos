import { notFound } from "next/navigation";
import { getAllSwaps, getLastPerformance, getPlannedSession, getSessionLogs, getSettings } from "@/lib/data";
import { targetLoad } from "@/lib/program-model";
import { getActiveProgram, programModels } from "@/lib/active-program";
import { cleanNum } from "@/lib/metrics";
import SessionLogger, { type SetState } from "./SessionLogger";
import Segmented from "@/app/components/Segmented";
import { PageHeader } from "@/app/components/ui";

export const dynamic = "force-dynamic";

export default async function SessionPage({ params }: { params: Promise<{ week: string; day: string }> }) {
  const renderedAt = Date.now();
  const { week: w, day: d } = await params;
  const week = Number(w);
  const program = await getActiveProgram();
  const wanted = decodeURIComponent(d);
  const day = program.codes.find((c) => c === wanted) ?? program.codes.find((c) => c.toUpperCase() === wanted.toUpperCase());
  if (!day || !Number.isInteger(week) || week < 1 || week > program.weeks) notFound();
  const exercises = program.dayExercises(week, day);
  if (!exercises.length) notFound();

  const session = await getPlannedSession("strength", week, day, program.id);
  // 1RMs as they stood before this session, so today's own sets don't shift today's targets.
  const [settings, logs, lastPerf, allSwaps] = await Promise.all([
    getSettings({ excludeSessionId: session?.id }),
    session ? getSessionLogs(session.id) : Promise.resolve({ sets: [], notes: [], swaps: [] }),
    // Every name ever logged: a slot can be swapped on the phone for any exercise, even offline.
    getLastPerformance("all", session?.id),
    getAllSwaps(),
  ]);
  // Swaps in any program: the planned name comes from the program the swap was logged in.
  const models = await programModels(allSwaps.map((x) => x.programId));
  const swapHistory = allSwaps
    .filter((x) => x.sessionId !== session?.id)
    .map((x) => ({ plannedName: models.get(x.programId)?.exerciseByKey(x.exerciseKey)?.name ?? "", exerciseName: x.exerciseName }));
  const info = program.session(day);
  const weekCodes = program.codes.filter((c) => program.dayExercises(week, c).length);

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
    <div className="space-y-6" data-sc-program={program.id}>
      <PageHeader
        back={{ href: "/program", label: "Program" }}
        title={info?.name ?? `Day ${day}`}
        badge={`Week ${week}`}
        lead={[program.weekMeta(week)?.meso, info?.focus].filter(Boolean).join(" · ")}
        right={
          <Segmented
            size="lg"
            active={day}
            items={weekCodes.map((x) => ({ key: x, label: x, href: `/session/${week}/${encodeURIComponent(x)}` }))}
          />
        }
      />
      <SessionLogger
        key={JSON.stringify([program.id, week, day, session?.id])}
        programId={program.id}
        renderedAt={renderedAt}
        week={week}
        day={day}
        exercises={exercises}
        targets={targets}
        plannedContacts={program.plannedContacts(week, day)}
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
        lifts={program.lifts}
        initialSwaps={Object.fromEntries(logs.swaps.map((x) => [x.exerciseKey, x.exerciseName]))}
        catalog={program.catalog()}
        swapHistory={swapHistory}
      />
    </div>
  );
}
