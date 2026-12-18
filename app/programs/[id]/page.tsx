import Link from "next/link";
import { notFound } from "next/navigation";
import { addDays, format, parseISO } from "date-fns";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { programs } from "@/db/schema";
import { getActiveProgram, getProgram } from "@/lib/active-program";
import { cancelProgramStart, activateProgramForm, deleteDraftProgram } from "@/lib/actions";
import { prettyDate, programWeek, todayISO, WEEKDAYS } from "@/lib/dates";
import { isMainLift, isWarmup } from "@/lib/program-model";
import { standardResults } from "@/lib/program-format/standards";
import { getSettings } from "@/lib/data";
import { StartProgramButton } from "@/app/components/SyncNotice";
import ConfirmDelete from "@/app/components/ConfirmDelete";
import StandardsList from "@/app/components/StandardsList";
import { Chevron, PageHeader, Toast } from "@/app/components/ui";
import { IssueList } from "../ImportProgram";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Today if it is a Monday, else the next Monday. */
function nextMonday(iso: string): string {
  const d = parseISO(iso);
  const add = (8 - d.getDay()) % 7;
  return format(addDays(d, add), "yyyy-MM-dd");
}

export default async function ProgramPreviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; imported?: string }>;
}) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  await getActiveProgram();
  const [{ error, imported }, program, active, settings, [row]] = await Promise.all([
    searchParams,
    getProgram(id),
    getActiveProgram(),
    getSettings(),
    db.select({ startDate: programs.startDate, issues: programs.issues, sourceName: programs.sourceName }).from(programs).where(eq(programs.id, id)),
  ]);
  if (!program || !row) notFound();
  const def = program.def;
  const isDraft = program.status === "draft";
  const today = todayISO();


  const sameAsActive = active.id !== program.id && stableJson(active.def) === stableJson(def);
  const warnings = row.issues ?? [];
  const exerciseCount = program.exercises.length;
  const weeks = Array.from({ length: program.weeks }, (_, i) => i + 1);

  return (
    <div className="space-y-7">
      <PageHeader
        back={{ href: "/programs", label: "Programs" }}
        title={def.name}
        badge={isDraft ? "Draft" : program.status === "active" ? "In use" : "Finished"}
        lead={def.description || undefined}
      />
      {imported && <Toast text="File read — check it below" />}
      {error && (
        <p className="rounded-2xl p-4 text-sm font-bold" style={{ background: "#fdecec" }} role="alert">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 md:gap-5">
        <Tile label="Weeks" value={String(def.weeks)} />
        <Tile label="Sessions / week" value={String(def.sessions.length)} />
        <Tile label="Exercises" value={String(exerciseCount)} />
        <Tile label="Phases" value={String(def.phases.length || "—")} />
      </div>

      {isDraft && (
        <section className="card card-featured p-5 md:p-7 space-y-4">
          <p className="text-xl font-extrabold tracking-tight">Start this program</p>
          {sameAsActive && <p className="text-sm font-bold">This file is identical to the program in use.</p>}
          <ul className="text-sm space-y-1.5" style={{ color: "#3b3934" }}>
            <li>
              • <b>{active.name}</b> stays in use until the selected Monday. Choosing a past date switches immediately. Logged sessions and reviews stay with their original program.
            </li>
            <li>• Your 1RMs and the &quot;last time&quot; of each exercise carry over (by exercise name).</li>
            <li>• Today, Program, Guide, Progress and the weekly review switch to this program from the start Monday.</li>
          </ul>
          {row.startDate && <form action={cancelProgramStart.bind(null,program.id)}><p>Scheduled for {prettyDate(row.startDate)}</p><button className="pill">Cancel scheduled start</button></form>}
          <form action={activateProgramForm} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="activeId" value={active.id}/>
            <input type="hidden" name="id" value={program.id} />
            <label className="block space-y-1">
              <span className="label">Week 1 starts (a Monday)</span>
              <input type="date" name="startDate" className="input" defaultValue={row.startDate ?? nextMonday(today)} required />
            </label>
            <StartProgramButton />
          </form>
          <div className="flex flex-wrap items-center gap-3">
            <a href={`/api/program/export?id=${program.id}`} download className="pill text-xs">⬇ Download this file again</a>
            <div className="w-44">
              <ConfirmDelete action={deleteDraftProgram.bind(null, program.id)} label="Delete draft" />
            </div>
          </div>
        </section>
      )}

      {warnings.length > 0 && (
        <section className="card p-5 md:p-7 text-sm space-y-2">
          <p className="text-lg font-extrabold tracking-tight">Worth a look ({warnings.length})</p>
          <p style={{ color: "var(--muted)" }}>The file was read; these didn&apos;t stop it.</p>
          <IssueList issues={warnings} />
        </section>
      )}

      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <section className="card p-5 md:p-7">
          <p className="text-lg font-extrabold tracking-tight mb-3">Typical week</p>
          <ul className="space-y-2.5">
            {def.schedule.map((d, i) => {
              const s = d.session ? program.session(d.session) : undefined;
              return (
                <li key={d.day} className="text-sm flex gap-3 items-start">
                  <span className="w-12 shrink-0 pill !px-0 !py-0.5 justify-center text-xs">{WEEKDAYS[i]}</span>
                  <span>
                    <b>{s ? s.name : d.plan}</b>
                    {s?.focus && <span style={{ color: "var(--muted)" }}> · {s.focus}</span>}
                    {!s && d.note && <span style={{ color: "var(--muted)" }}> · {d.note}</span>}
                    {(s?.duration || d.duration) && <span style={{ color: "var(--muted)" }}> · {s?.duration || d.duration}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
          {program.conditioningOffset < 0 && program.hasConditioning && (
            <p className="text-xs mt-3" style={{ color: "var(--muted)" }}>Conditioning has no day in the week; it can be logged any day.</p>
          )}
        </section>

        <section className="card p-5 md:p-7">
          <p className="text-lg font-extrabold tracking-tight mb-3">Phases</p>
          {def.phases.length === 0 && <p className="text-sm" style={{ color: "var(--muted)" }}>No phases in the file.</p>}
          <ul className="space-y-3">
            {def.phases.map((p) => (
              <li key={p.name} className="text-sm">
                <p className="font-bold">
                  {p.name} <span style={{ color: "var(--muted)" }}>· weeks {p.fromWeek === p.toWeek ? p.fromWeek : `${p.fromWeek}–${p.toWeek}`}</span>
                </p>
                {p.goal && <p style={{ color: "var(--muted)" }}>{p.goal}</p>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card p-5 md:p-7">
        <p className="text-lg font-extrabold tracking-tight">Week by week</p>
        <p className="text-sm mb-3" style={{ color: "var(--muted)" }}>Open a week to see every exercise as the session screen will show it.</p>
        <div className="space-y-2">
          {weeks.map((w) => {
            const meta = program.weekMeta(w)!;
            const codes = program.codes.filter((c) => program.dayExercises(w, c).length);
            return (
              <details key={w} className="group well p-3.5" open={w === 1}>
                <summary className="flex items-center justify-between gap-3 cursor-pointer list-none">
                  <span className="min-w-0">
                    <b>Week {w}</b>
                    <span className="text-sm" style={{ color: "var(--muted)" }}>
                      {meta.meso ? ` · ${meta.meso}` : ""}
                      {program.hasContacts ? ` · ${meta.contacts.total} contacts` : ""}
                      {meta.note ? ` · ${meta.note}` : ""}
                      {program.conditioningWeek(w) ? ` · conditioning: ${program.conditioningWeek(w)!.system}` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0 text-xs font-bold">
                    {codes.join(" · ")}
                    <Chevron className="transition-transform group-open:rotate-180" />
                  </span>
                </summary>
                <div className="grid gap-3 mt-3 md:grid-cols-2 xl:grid-cols-3">
                  {codes.map((c) => {
                    const s = program.session(c);
                    const list = program.dayExercises(w, c);
                    return (
                      <div key={c} className="bg-white rounded-2xl p-3.5 text-sm">
                        <p className="font-extrabold">
                          {s?.name ?? c}
                          <span className="font-semibold" style={{ color: "var(--muted)" }}>
                            {s?.weekday ? ` · ${s.weekday}` : ""}
                            {program.hasContacts ? ` · ${program.plannedContacts(w, c)} contacts` : ""}
                          </span>
                        </p>
                        <ul className="mt-2 space-y-1">
                          {list.map((e) => (
                            <li key={e.key} className="flex gap-2">
                              <span className="w-7 shrink-0 text-xs font-bold pt-0.5" style={{ color: "var(--muted)" }}>{e.order}</span>
                              <span className="min-w-0">
                                <span className={isMainLift(e) ? "font-bold" : ""}>{e.name}</span>
                                {!isWarmup(e) && (
                                  <span style={{ color: "var(--muted)" }}>
                                    {" "}
                                    · {e.setsLabel}×{e.reps}
                                    {e.intensity ? ` @ ${e.intensity}` : ""}
                                  </span>
                                )}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </div>
      </section>

      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
        <section className="card p-5 md:p-7">
          <p className="text-lg font-extrabold tracking-tight mb-3">1RM lifts</p>
          {def.lifts.length === 0 && <p className="text-sm" style={{ color: "var(--muted)" }}>No 1RM lifts: loads are by RPE only.</p>}
          <ul className="space-y-2 text-sm">
            {def.lifts.map((l) => (
              <li key={l.key}>
                <b>{l.name}</b>
                <span style={{ color: "var(--muted)" }}>
                  {" "}
                  · {l.unit} · now {settings.oneRmInfo[l.key]?.value ?? "not set"} · from {l.exercises.join(", ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
        {def.standards.length > 0 && (
          <section className="card p-5 md:p-7">
            <p className="text-lg font-extrabold tracking-tight mb-3">Strength standards{def.standardsBy ? ` (${def.standardsBy})` : ""}</p>
            <StandardsList rows={standardResults(def.standards, def.lifts, settings.oneRms, settings.bodyweight)} />
          </section>
        )}
      </div>

      {!isDraft && (
        <div className="flex flex-wrap gap-2">
          <a href={`/api/program/export?id=${program.id}`} download className="btn btn-outline">⬇ Export program + progress</a>
          {program.status === "active" && <Link href="/program" className="btn btn-outline">Open the program</Link>}
        </div>
      )}
      {!isDraft && program.startDate && (
        <p className="text-xs" style={{ color: "var(--muted)" }}>
          Started {prettyDate(program.startDate)}{row.sourceName ? ` · from ${row.sourceName}` : ""}
        </p>
      )}
    </div>
  );
}

/** JSON with object keys sorted (the database stores JSON with its own key order). */
function stableJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stableJson).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4 md:p-5">
      <p className="text-xs md:text-sm font-bold" style={{ color: "var(--muted)" }}>{label}</p>
      <p className="text-3xl md:text-4xl font-extrabold tabular-nums tracking-tight mt-2">{value}</p>
    </div>
  );
}
