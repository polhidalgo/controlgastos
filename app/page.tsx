import Link from "next/link";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { getReviews, getSettings, getWeekSessions } from "@/lib/data";
import { rateSession } from "@/lib/actions";
import { dayOffset, prettyDate, programWeek, todayISO, weekDayDate } from "@/lib/dates";
import { getActiveProgram } from "@/lib/active-program";
import { isMainLift, targetLoad, WEEKDAY_NAMES, WEEKDAYS, type ProgramModel } from "@/lib/program-model";
import type { Session } from "@/db/schema";
import VideoLink from "./components/VideoLink";
import { Arrow, CheckIcon, DAY_STYLE, Floater, PageHeader, Poster, sessionStyle, Toast } from "./components/ui";
import StripScroller from "./components/StripScroller";
import OfflineSetup from "./components/OfflineSetup";

export const dynamic = "force-dynamic";

export default async function Today({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const program = await getActiveProgram();
  return (
    <div className="contents" data-sc-program={program.id}>
      <TodayPage searchParams={searchParams} />
    </div>
  );
}

async function TodayPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const [{ saved }, settings, reviews, program] = await Promise.all([searchParams, getSettings(), getReviews(), getActiveProgram()]);
  const today = todayISO();
  const week = programWeek(settings.startDate, today);
  const W = program.weeks;
  const first = program.codes[0] ?? "A";

  if (week < 1) {
    const days = differenceInCalendarDays(parseISO(settings.startDate), parseISO(today));
    return (
      <Hero
        title="Not started yet."
        text={`Week 1 starts ${prettyDate(settings.startDate)} — in ${days} day${days === 1 ? "" : "s"}.`}
        actions={
          <>
            <OfflineSetup precache={["/", `/session/1/${encodeURIComponent(first)}`]} />
            <Link href={`/session/1/${first}`} className="btn btn-primary">Preview Week 1 · {program.session(first)?.name ?? `Day ${first}`}</Link>
            <Link href="/program" className="btn btn-outline">See the {W} weeks</Link>
          </>
        }
      />
    );
  }

  if (week > W) {
    return (
      <Hero
        title="Program complete."
        text={`${W} weeks done. Export it with its Progression sheet to see what worked, write the next block in the template and import it — your 1RMs carry over.`}
        actions={
          <>
            <a href="/api/program/export" download className="btn btn-primary">⬇ Export results</a>
            <Link href="/programs" className="btn btn-yellow">Import next program</Link>
            <Link href="/review" className="btn btn-outline">Reviews</Link>
          </>
        }
      />
    );
  }

  const meta = program.weekMeta(week)!;
  const sessions = await getWeekSessions(week, program.id);
  const offset = dayOffset(settings.startDate, today);
  const plan = program.planForOffset(offset);
  const strength = (d: string) => sessions.find((s) => s.kind === "strength" && s.day === d);
  const mats = sessions.filter((s) => s.kind === "mat");
  const condMain = sessions.find((s) => s.kind === "conditioning" && s.day === "main");
  const weekCodes = program.codes.filter((d) => program.dayExercises(week, d).length);
  const pending = weekCodes.filter((d) => {
    const at = program.offsetOf(d);
    return at >= 0 && at < offset && strength(d)?.status !== "completed" && !(plan.type === "strength" && plan.day === d);
  });
  const condDay = program.conditioningOffset >= 0 ? WEEKDAY_NAMES[program.conditioningOffset] : null;
  const toRate = sessions.filter((s) => s.source && s.sessionRpe == null);
  const lastReview = reviews[0];
  const daysElapsed = differenceInCalendarDays(parseISO(today), parseISO(settings.startDate)) + 1;
  const pct = Math.min(100, (daysElapsed / (W * 7)) * 100);
  const matsToday = mats.filter((s) => s.date === today);
  const todayLine =
    plan.type === "strength"
      ? `${program.session(plan.day)?.name ?? `Day ${plan.day}`} today.`
      : plan.type === "mat"
        ? "Mat day."
        : plan.type === "conditioning"
          ? "Conditioning day."
          : "Rest day.";

  return (
    <div className="space-y-7">
      <PageHeader title="Today" badge={<>🔥 Week {week} of {W}</>} lead={`${meta.meso} · ${prettyDate(today)}. ${todayLine}`} />
      {/* Keep this week's sessions on the phone so they open in the gym without signal. */}
      <OfflineSetup precache={["/", ...weekCodes.map((d) => `/session/${week}/${encodeURIComponent(d)}`)]} />

      {saved === "mat" && <Toast text="Mat session saved" />}

      {/* Week strip: category-pill row */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 animate-slide-up min-w-0" style={{ animationDelay: "80ms" }}>
        <div className="shrink-0 rounded-full p-1 pr-4 inline-flex items-center gap-3 border-2 self-start" style={{ borderColor: "var(--ink)" }}>
          <span className="rounded-full px-3.5 py-1.5 text-sm font-bold text-white" style={{ background: "var(--ink)" }}>
            Day {Math.min(daysElapsed, W * 7)}/{W * 7}
          </span>
          <span className="relative w-24 md:w-32 h-2.5 rounded-full overflow-hidden" style={{ background: "var(--surface-2)" }}>
            <span className="absolute inset-y-0 left-0 rounded-full bar-stripes" style={{ width: `${pct}%`, backgroundColor: "var(--yellow)" }} />
          </span>
        </div>
        <span className="hidden lg:block w-px h-9 shrink-0" style={{ background: "var(--ink)", opacity: 0.6 }} />
        <WeekStrip program={program} week={week} offset={offset} startDate={settings.startDate} sessions={sessions} />
      </div>

      {toRate.map((s) => (
        <RateCard key={s.id} session={s} />
      ))}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3 stagger [&>*]:min-w-0">
        {plan.type === "strength" && (
          <StrengthCard program={program} week={week} day={plan.day} session={strength(plan.day)} oneRms={settings.oneRms} today />
        )}

        {plan.type === "conditioning" && program.conditioningWeek(week) && (
          <ConditioningCard program={program} week={week} weekday={WEEKDAY_NAMES[offset]} done={condMain} />
        )}

        {plan.type === "mat" && (
          <article className={`card p-2.5 flex flex-col ${matsToday.length ? "" : "card-featured"}`}>
            <Poster
              tone={DAY_STYLE.MAT.tone}
              art={DAY_STYLE.MAT.art}
              tag={matsToday.length ? "Done" : "Today"}
              tagTone={matsToday.length ? "yellow" : "red"}
              eyebrow={`Mat day · ${mats.length} logged this week`}
              title="On the mat"
              sub={plan.optionalConditioning ? `Your own mat plan. Optional conditioning fits today${condDay ? ` or ${condDay}` : ""}.` : "Your own mat plan."}
            />
            <div className="p-2.5 pt-4 mt-auto space-y-2">
              {matsToday.map((m) => (
                <Link key={m.id} href={`/mat?id=${m.id}`} className="flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 text-sm font-bold" style={{ background: "var(--surface-2)" }}>
                  <span className="truncate">✓ {m.protocol ?? "Mat"} · {m.durationMin ?? "?"} min{m.sessionRpe != null ? ` · RPE ${m.sessionRpe}` : ""}</span>
                  <Arrow />
                </Link>
              ))}
              <Link href="/mat" className={`btn w-full ${matsToday.length ? "btn-outline" : "btn-yellow text-lg"}`}>
                {matsToday.length ? "+ Log another" : "+ Log mat session"}
              </Link>
              {plan.optionalConditioning && (
                <Link href={`/conditioning/${week}`} className="btn btn-outline w-full">Optional conditioning</Link>
              )}
            </div>
          </article>
        )}

        {plan.type === "rest" && (
          <article className="card p-2.5">
            <Poster
              tone={DAY_STYLE.REST.tone}
              art={DAY_STYLE.REST.art}
              tag="Today"
              tagTone="ink"
              eyebrow={WEEKDAY_NAMES[offset]}
              title="Rest day"
              sub={offset === 6 ? "Recover. The weekly review runs tonight at 8 pm." : "Recover."}
            />
          </article>
        )}

        {pending.map((d) => (
          <StrengthCard key={d} program={program} week={week} day={d} session={strength(d)} oneRms={settings.oneRms} />
        ))}

        {plan.type !== "mat" && (
          <Link href="/mat" className="card card-hover p-2.5 block">
            <Poster tone="ink" art="medball" title="Mat" eyebrow={`${mats.length} logged this week`} sub="Rounds, drilling, open mat — log the load." height={170} artSize={120} />
            <p className="px-2.5 py-3 font-bold flex items-center justify-between">+ Log mat session <Arrow /></p>
          </Link>
        )}

        {program.hasConditioning && (
        <Link href={`/conditioning/${week}`} className="card card-hover p-2.5 block">
          <Poster
            tone={DAY_STYLE.COND.tone}
            art={DAY_STYLE.COND.art}
            title="Conditioning"
            eyebrow={condMain ? "Done this week" : "This week"}
            tag={condMain ? "Done" : undefined}
            tagTone="ink"
            sub={program.conditioningWeek(week)?.system}
            height={170}
            artSize={120}
          />
          <p className="px-2.5 py-3 font-bold flex items-center justify-between">{condMain ? "View session" : "Log conditioning"} <Arrow /></p>
        </Link>
        )}

        {lastReview && (
          <Link href="/review" className="card card-hover p-2.5 block">
            <Poster tone="yellow" art="ring" title={`Week ${lastReview.week}`} eyebrow="Weekly review" tag="New" sub="Your coach's analysis and next week's plan." height={170} artSize={120} />
            <p className="px-2.5 py-3 font-bold flex items-center justify-between">Read the review <Arrow /></p>
          </Link>
        )}
      </div>

    </div>
  );
}

/** Imported Zepp workout waiting for its RPE: one tap per number. */
function RateCard({ session }: { session: Session }) {
  const title = session.kind === "mat" ? session.protocol ?? "Mat session" : `Conditioning (${session.day})`;
  const href = session.kind === "mat" ? `/mat?id=${session.id}` : `/conditioning/${session.week}`;
  return (
    <section className="card card-featured p-5 space-y-3 animate-pop">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="badge-yellow">⌚ From Zepp</span>
          <p className="text-xl font-extrabold tracking-tight mt-2">How hard was {title}?</p>
          <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
            {prettyDate(session.date)} · {session.durationMin} min{session.avgHr ? ` · avg ${session.avgHr} / max ${session.maxHr} bpm` : ""}
          </p>
        </div>
        <Link href={href} className="pill !py-1 !px-3 text-xs shrink-0">Details</Link>
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
          <form key={v} action={rateSession.bind(null, session.id, v)}>
            <button className="w-full h-11 rounded-full text-sm font-extrabold border-2 transition-all active:scale-90 hover:bg-[var(--yellow)]" style={{ borderColor: "var(--ink)" }} aria-label={`RPE ${v}`}>
              {v}
            </button>
          </form>
        ))}
      </div>
    </section>
  );
}

function Hero({ title, text, actions }: { title: string; text: string; actions: React.ReactNode }) {
  return (
    <section className="relative isolate overflow-hidden rounded-[2rem] border-2 min-h-[70vh] flex items-center justify-center text-center px-6 py-16 animate-slide-up" style={{ borderColor: "var(--ink)", background: "#fffde6" }}>
      <div className="grid-room" />
      <Floater name="kettlebell" size={130} className="left-[6%] top-[10%]" rotate={-10} />
      <Floater name="coil" size={150} className="left-[4%] bottom-[8%]" rotate={20} duration={7} delay={1} />
      <Floater name="sphere" size={90} className="right-[10%] top-[12%]" duration={5} delay={0.5} />
      <Floater name="plate" size={140} className="right-[5%] bottom-[10%]" rotate={-15} duration={8} />
      <div className="max-w-xl space-y-5">
        <h1 className="h-display text-5xl md:text-7xl">{title}</h1>
        <p className="lead">{text}</p>
        <div className="flex flex-wrap justify-center gap-3">{actions}</div>
      </div>
    </section>
  );
}

function WeekStrip({ program, week, offset, startDate, sessions }: { program: ProgramModel; week: number; offset: number; startDate: string; sessions: Session[] }) {
  const items = WEEKDAYS.map((label, i) => {
    const p = program.planForOffset(i);
    const date = weekDayDate(startDate, week, i);
    let tag = "Rest";
    let href: string | null = null;
    let state: "done" | "progress" | "none" = "none";
    if (p.type === "strength") {
      tag = p.day;
      href = `/session/${week}/${p.day}`;
      const s = sessions.find((x) => x.kind === "strength" && x.day === p.day);
      state = s ? (s.status === "completed" ? "done" : "progress") : "none";
    } else if (p.type === "mat") {
      tag = "Mat";
      href = "/mat";
      state = sessions.some((x) => x.kind === "mat" && x.date === date) ? "done" : "none";
    } else if (p.type === "conditioning") {
      tag = "Cond";
      href = `/conditioning/${week}`;
      state = sessions.some((x) => x.kind === "conditioning" && x.day === "main") ? "done" : "none";
    }
    return { label, tag, href, state, isToday: i === offset };
  });

  return (
    <StripScroller className="flex gap-2 overflow-x-auto -mx-4 px-4 md:-mx-8 md:px-8 lg:mx-0 lg:px-0 lg:flex-nowrap pb-1 min-w-0 [scrollbar-width:none]">
      {items.map((it) => {
        const inner = (
          <>
            <span className="opacity-60 font-semibold">{it.label}</span>
            {it.tag}
            {it.state === "done" && (
              <span className="w-4 h-4 rounded-full flex items-center justify-center" style={{ background: it.isToday ? "var(--yellow)" : "var(--green)", color: it.isToday ? "var(--ink)" : "#fff" }}>
                <CheckIcon size={9} />
              </span>
            )}
            {it.state === "progress" && <span className="w-2 h-2 rounded-full" style={{ background: "var(--amber)" }} />}
          </>
        );
        return it.href ? (
          <Link key={it.label} href={it.href} className="pill shrink-0" data-active={it.isToday}>
            {inner}
          </Link>
        ) : (
          <span key={it.label} className="pill shrink-0 !border-dashed opacity-70" data-active={it.isToday}>
            {inner}
          </span>
        );
      })}
    </StripScroller>
  );
}

function StrengthCard({
  program,
  week,
  day,
  session,
  oneRms,
  today,
}: {
  program: ProgramModel;
  week: number;
  day: string;
  session?: Session;
  oneRms: Parameters<typeof targetLoad>[1];
  today?: boolean;
}) {
  const list = program.dayExercises(week, day);
  const main = list.filter(isMainLift);
  const done = session?.status === "completed";
  const style = sessionStyle(day, program.codes.indexOf(day));
  const info = program.session(day);
  return (
    <article className={`card card-hover p-2.5 flex flex-col ${today && !done ? "md:row-span-2 card-featured" : ""}`}>
      <Link href={`/session/${week}/${day}`} className="block">
        <Poster
          tone={style.tone}
          art={style.art}
          tag={done ? "Done" : today ? "Today" : "Catch up"}
          tagTone={done ? "ink" : "red"}
          eyebrow={today ? `${info?.weekday || "Today"} · strength` : info?.weekday ? `Planned ${info.weekday}` : "Catch up"}
          title={info?.name ?? `Day ${day}`}
          sub={info?.focus}
          height={today && !done ? 250 : 210}
          artSize={today && !done ? 175 : 150}
        />
      </Link>
      <div className="p-2.5 pt-4 flex-1 flex flex-col">
        <ul className="space-y-2">
          {main.map((ex) => {
            const t = targetLoad(ex, oneRms);
            return (
              <li key={ex.key} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate font-semibold">{ex.name}</span>
                <span className="flex items-center gap-2 shrink-0">
                  <span style={{ color: "var(--muted)" }} className="tabular-nums">
                    {ex.setsLabel}×{ex.reps}
                    {t ? ` · ${t} kg` : ""}
                  </span>
                  <VideoLink url={ex.video} compact />
                </span>
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap gap-1.5 mt-4">
          <span className="chip">{list.length} exercises</span>
          {program.hasContacts && <span className="chip">{program.plannedContacts(week, day)} jump contacts</span>}
          {info?.duration && <span className="chip">{info.duration}</span>}
        </div>
        <Link
          href={`/session/${week}/${day}`}
          className={`btn w-full mt-auto ${done ? "btn-outline" : today ? "btn-yellow text-lg" : "btn-primary"}`}
          style={{ marginTop: "1.25rem" }}
        >
          {done ? "View session" : session ? "Continue session" : "Start session"} <Arrow />
        </Link>
      </div>
    </article>
  );
}

function ConditioningCard({ program, week, weekday, done }: { program: ProgramModel; week: number; weekday: string; done?: Session }) {
  const c = program.conditioningWeek(week)!;
  return (
    <article className={`card card-hover p-2.5 flex flex-col ${done ? "" : "md:row-span-2 card-featured"}`}>
      <Poster tone={DAY_STYLE.COND.tone} art={DAY_STYLE.COND.art} tag={done ? "Done" : "Today"} tagTone={done ? "ink" : "red"} eyebrow={`${weekday} · conditioning`} title={c.system} height={250} artSize={170} />
      <div className="p-2.5 pt-4 flex-1 flex flex-col">
        <p className="font-semibold">{c.main}</p>
        <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>Alternative: {c.alternative}</p>
        <Link href={`/conditioning/${week}`} className={`btn w-full mt-auto ${done ? "btn-outline" : "btn-yellow text-lg"}`} style={{ marginTop: "1.25rem" }}>
          {done ? "View" : "Log conditioning"} <Arrow />
        </Link>
      </div>
    </article>
  );
}
