import Link from "next/link";
import { getAllSessions, getSettings } from "@/lib/data";
import { prettyDate, programWeek, todayISO, weekDayDate } from "@/lib/dates";
import { getActiveProgram } from "@/lib/active-program";
import { isMainLift, numberWord, targetLoad, type ProgramModel } from "@/lib/program-model";
import type { Session } from "@/db/schema";
import { Art, Arrow, CheckIcon, CheckItem, Chevron, PageHeader, sessionStyle } from "../components/ui";

export const dynamic = "force-dynamic";

const MESO_ART = ["kettlebell", "plate_red", "coil_green"] as const;

export default async function ProgramPage() {
  const [settings, sessions, program] = await Promise.all([getSettings(), getAllSessions(), getActiveProgram()]);
  const current = programWeek(settings.startDate, todayISO());
  const phases = program.def.phases;
  const weeks = Array.from({ length: program.weeks }, (_, i) => program.weekMeta(i + 1)!);
  const n = program.codes.length;
  const hasMat = program.def.schedule.some((d) => d.plan.startsWith("Mat"));
  const lead = `${numberWord(n)} strength day${n === 1 ? "" : "s"}${program.hasConditioning ? ", one conditioning block" : ""}${hasMat ? " and your own mat work" : ""}. Every week, mapped out.`;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Program"
        badge={`${program.weeks} weeks`}
        lead={lead}
        right={
          <Link href="/guide" className="btn btn-primary">
            Rules & guide <Arrow />
          </Link>
        }
      />

      {/* Mesocycle jump pills */}
      <div className="flex flex-wrap gap-2 animate-slide-up" style={{ animationDelay: "80ms" }}>
        {phases.map((m, i) => (
          <a key={m.name} href={`#meso-${i}`} className="pill">
            {m.name} <span className="opacity-60 font-semibold">W{m.fromWeek === m.toWeek ? m.fromWeek : `${m.fromWeek}–${m.toWeek}`}</span>
          </a>
        ))}
      </div>

      {(phases.length ? phases : [{ name: program.name, fromWeek: 1, toWeek: program.weeks, goal: "", mainLifts: "", weightlifting: "", plyometrics: "", conditioning: "" }]).map((m, mi) => {
        const phaseWeeks = weeks.filter((w) => w.week >= m.fromWeek && w.week <= m.toWeek);
        const range = m.fromWeek === m.toWeek ? `${m.fromWeek}` : `${m.fromWeek}–${m.toWeek}`;
        return (
          <section key={m.name} id={`meso-${mi}`} className="space-y-4 scroll-mt-24">
            {/* Enterprise-style band */}
            <div className="card p-5 md:p-7 grid md:grid-cols-[1.1fr_2fr] gap-5 items-center relative overflow-hidden">
              <div className="flex items-center gap-4">
                <Art name={MESO_ART[mi % 3]} className="w-16 md:w-20 hover-wobble" />
                <div>
                  <p className="text-2xl md:text-3xl font-extrabold tracking-tight leading-none">{m.name}</p>
                  <p className="text-sm font-semibold mt-1" style={{ color: "var(--muted)" }}>Weeks {range}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                {m.goal && <Feature title="Goal" text={m.goal} />}
                {m.mainLifts && <Feature title="Main lifts" text={m.mainLifts} />}
                {m.plyometrics && <Feature title="Plyometrics" text={m.plyometrics} />}
                {m.conditioning && <Feature title="Conditioning" text={m.conditioning} />}
              </div>
            </div>

            {phaseWeeks.map((w) => {
              const isCurrent = w.week === current;
              return (
                <details key={w.week} open={isCurrent} className={`card group/week ${isCurrent ? "card-featured" : ""}`}>
                  <summary className="p-4 md:p-5 flex items-center justify-between gap-3 cursor-pointer list-none">
                    <div className="min-w-0">
                      <p className="text-xl font-extrabold tracking-tight flex items-center gap-2">
                        Week {w.week}
                        {isCurrent && <span className="badge-yellow">This week</span>}
                      </p>
                      <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
                        {prettyDate(weekDayDate(settings.startDate, w.week, 0))} – {prettyDate(weekDayDate(settings.startDate, w.week, 6))}
                        {program.hasContacts ? ` · ${w.contacts.total} contacts` : ""}
                        {w.note ? ` · ${w.note}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <DayDots program={program} week={w.week} sessions={sessions} />
                      <span className="w-8 h-8 rounded-full border-2 flex items-center justify-center transition-transform group-open/week:rotate-180" style={{ borderColor: "var(--ink)" }}>
                        <Chevron />
                      </span>
                    </div>
                  </summary>
                  <div className="px-3 pb-3 md:px-4 md:pb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {program.codes.filter((d) => program.dayExercises(w.week, d).length).map((d) => (
                      <TierCard key={d} program={program} week={w.week} day={d} contacts={w.contacts[d]} session={sessions.find((s) => s.kind === "strength" && s.week === w.week && s.day === d)} oneRms={settings.oneRms} />
                    ))}
                    {program.hasConditioning && (
                      <CondTier program={program} week={w.week} done={sessions.some((s) => s.kind === "conditioning" && s.week === w.week && s.day === "main")} mats={sessions.filter((s) => s.kind === "mat" && s.week === w.week).length} />
                    )}
                  </div>
                </details>
              );
            })}
          </section>
        );
      })}

      <section className="card p-5 md:p-7 grid md:grid-cols-[1.4fr_1fr] gap-5 items-center">
        <div>
          <p className="text-xl font-extrabold tracking-tight">Program file (.xlsx)</p>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
            This program in the standard template, with a <b style={{ color: "var(--ink)" }}>Progression</b> sheet (did it work? 1RMs, e1RM per week, week by week, every exercise first vs last) and the full set and session logs. Use it to write the next program; a blank template is there too.
          </p>
        </div>
        <div className="flex flex-col gap-2.5">
          <a href="/api/program/export" download className="btn btn-primary">
            ⬇ Export program + progress
          </a>
          <a href="/api/program/export?blank=1" download className="btn btn-outline">
            Blank template
          </a>
          <Link href="/programs" className="btn btn-outline">
            Import a program <Arrow />
          </Link>
        </div>
      </section>
    </div>
  );
}

function Feature({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <p className="font-extrabold">{title}</p>
      <p className="mt-0.5 leading-snug" style={{ color: "var(--muted)" }}>{text}</p>
    </div>
  );
}

function DayDots({ program, week, sessions }: { program: ProgramModel; week: number; sessions: Session[] }) {
  return (
    <div className="hidden sm:flex gap-1">
      {program.codes.filter((d) => program.dayExercises(week, d).length).map((d) => {
        const s = sessions.find((x) => x.kind === "strength" && x.week === week && x.day === d);
        const done = s?.status === "completed";
        return (
          <span
            key={d}
            className="w-8 h-8 rounded-full text-xs font-extrabold flex items-center justify-center border-2"
            style={
              done
                ? { background: "var(--ink)", color: "var(--yellow)", borderColor: "var(--ink)" }
                : s
                  ? { background: "var(--yellow)", color: "var(--ink)", borderColor: "var(--ink)" }
                  : { borderColor: "var(--border)", color: "var(--muted)" }
            }
          >
            {done ? <CheckIcon size={12} /> : d}
          </span>
        );
      })}
    </div>
  );
}

function TierCard({
  program,
  week,
  day,
  contacts,
  session,
  oneRms,
}: {
  program: ProgramModel;
  week: number;
  day: string;
  contacts: number;
  session?: Session;
  oneRms: Parameters<typeof targetLoad>[1];
}) {
  const main = program.dayExercises(week, day).filter(isMainLift);
  const info = program.session(day);
  const done = session?.status === "completed";
  return (
    <div className="rounded-2xl border p-4 flex flex-col bg-white transition-transform hover:-translate-y-1 duration-300" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-center gap-2">
        <Art name={sessionStyle(day, program.codes.indexOf(day)).art} className="w-8 h-8 object-contain" />
        <p className="text-2xl font-extrabold tracking-tight">{info?.name ?? `Day ${day}`}</p>
        {done && <span className="ml-auto badge-new" style={{ background: "var(--ink)" }}>Done</span>}
        {!done && session && <span className="ml-auto badge-yellow">In progress</span>}
      </div>
      <p className="text-sm mt-2 leading-snug min-h-[4.2em]" style={{ color: "var(--muted)" }}>{info?.focus}</p>
      {program.hasContacts && (
        <p className="mt-3">
          <span className="text-3xl font-extrabold tabular-nums">{contacts}</span>
          <span className="text-xs font-bold"> contacts</span>
        </p>
      )}
      <p className="text-xs mb-3" style={{ color: "var(--muted)" }}>{[info?.weekday, info?.duration].filter(Boolean).join(" · ")}</p>
      <Link href={`/session/${week}/${day}`} className={`btn btn-sm w-full ${done ? "btn-outline" : "btn-primary"}`}>
        {done ? "View session" : session ? "Continue" : `Open ${info?.name ?? `Day ${day}`}`}
      </Link>
      <p className="text-xs font-extrabold mt-4 mb-2">Main lifts:</p>
      <ul className="space-y-1.5">
        {main.map((ex) => {
          const t = targetLoad(ex, oneRms);
          return (
            <CheckItem key={ex.key}>
              <span className="font-semibold">{ex.name}</span>{" "}
              <span style={{ color: "var(--muted)" }}>
                {ex.setsLabel}×{ex.reps}
                {t ? ` · ${t} kg` : ""}
              </span>
            </CheckItem>
          );
        })}
      </ul>
    </div>
  );
}

function CondTier({ program, week, done, mats }: { program: ProgramModel; week: number; done: boolean; mats: number }) {
  const c = program.conditioningWeek(week);
  return (
    <div className="rounded-2xl p-4 flex flex-col relative overflow-hidden" style={{ background: "var(--yellow-soft)" }}>
      <div className="flex items-center gap-2">
        <Art name="coil" className="w-8 h-8 object-contain" />
        <p className="text-2xl font-extrabold tracking-tight">Conditioning</p>
      </div>
      <p className="text-sm font-semibold mt-2">{c?.system}</p>
      <p className="text-sm mt-1 leading-snug" style={{ color: "var(--muted)" }}>{c?.main}</p>
      <div className="mt-auto pt-4 space-y-2">
        {mats > 0 && (
          <Link href="/mat" className="block text-xs font-bold underline underline-offset-2">
            + {mats} mat session{mats > 1 ? "s" : ""} this week
          </Link>
        )}
        <Link href={`/conditioning/${week}`} className={`btn btn-sm w-full ${done ? "btn-outline" : "btn-yellow"}`} style={done ? undefined : { border: "2px solid var(--ink)" }}>
          {done ? "✓ Logged" : "Open"} <Arrow />
        </Link>
      </div>
    </div>
  );
}
