import Link from "next/link";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { getReviews, getSettings, getWeekSessions } from "@/lib/data";
import { dayOffset, planForOffset, prettyDate, programWeek, todayISO, weekDayDate, WEEKDAYS, DAY_OFFSET } from "@/lib/dates";
import {
  DAY_INFO,
  getConditioningWeek,
  getDayExercises,
  getWeekMeta,
  isMainLift,
  plannedContacts,
  targetLoad,
  TOTAL_WEEKS,
  type StrengthDay,
} from "@/lib/program";
import type { Session } from "@/db/schema";
import VideoLink from "./components/VideoLink";

export const dynamic = "force-dynamic";

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const [{ saved }, settings, reviews] = await Promise.all([searchParams, getSettings(), getReviews()]);
  const today = todayISO();
  const week = programWeek(settings.startDate, today);

  if (week < 1) {
    const days = differenceInCalendarDays(parseISO(settings.startDate), parseISO(today));
    return (
      <div className="space-y-4 animate-slide-up">
        <Header title="Not started yet" subtitle={`Week 1 starts ${prettyDate(settings.startDate)} — in ${days} day${days === 1 ? "" : "s"}`} />
        <Link href="/session/1/A" className="card block p-4">Preview Week 1 · Day A →</Link>
      </div>
    );
  }

  if (week > TOTAL_WEEKS) {
    return (
      <div className="space-y-4 animate-slide-up">
        <Header title="Program complete 🎉" subtitle="8 weeks done. Check your progress and the weekly reviews." />
        <div className="grid grid-cols-2 gap-3">
          <Link href="/progress" className="btn btn-ghost">Progress</Link>
          <Link href="/review" className="btn btn-primary">Reviews</Link>
        </div>
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Starting a new block? Update the start date and your new 1RMs in Settings.
        </p>
      </div>
    );
  }

  const meta = getWeekMeta(week)!;
  const sessions = await getWeekSessions(week);
  const offset = dayOffset(settings.startDate, today);
  const plan = planForOffset(offset);
  const strength = (d: StrengthDay) => sessions.find((s) => s.kind === "strength" && s.day === d);
  const mats = sessions.filter((s) => s.kind === "mat");
  const condMain = sessions.find((s) => s.kind === "conditioning" && s.day === "main");
  const pending = (["A", "B", "C"] as StrengthDay[]).filter(
    (d) => DAY_OFFSET[d] < offset && strength(d)?.status !== "completed" && !(plan.type === "strength" && plan.day === d),
  );
  const lastReview = reviews[0];
  const daysElapsed = differenceInCalendarDays(parseISO(today), parseISO(settings.startDate)) + 1;

  return (
    <div className="space-y-4 animate-slide-up">
      <Header title={`Week ${week} of ${TOTAL_WEEKS}`} subtitle={`${meta.meso} · ${prettyDate(today)}`} />

      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--surface-2)" }}>
        <div className="h-full rounded-full" style={{ width: `${(daysElapsed / (TOTAL_WEEKS * 7)) * 100}%`, background: "var(--accent)" }} />
      </div>

      {saved === "mat" && <Toast text="Mat session saved" />}

      <WeekStrip week={week} offset={offset} startDate={settings.startDate} sessions={sessions} />

      {plan.type === "strength" && (
        <StrengthCard week={week} day={plan.day} session={strength(plan.day)} oneRms={settings.oneRms} today />
      )}

      {plan.type === "conditioning" && <ConditioningCard week={week} done={condMain} />}

      {plan.type === "mat" && (
        <div className="card p-4 space-y-3">
          <div>
            <p className="label">Today</p>
            <h2 className="text-xl font-bold mt-0.5">Mat day</h2>
            <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
              Your own mat plan.{plan.optionalConditioning ? " Optional conditioning fits today or Saturday." : ""}
            </p>
          </div>
          <Link href="/mat" className="btn btn-primary w-full">+ Log mat session</Link>
          {plan.optionalConditioning && (
            <Link href={`/conditioning/${week}`} className="btn btn-ghost w-full">Optional conditioning</Link>
          )}
        </div>
      )}

      {plan.type === "rest" && (
        <div className="card p-4">
          <p className="label">Today</p>
          <h2 className="text-xl font-bold mt-0.5">Rest day</h2>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
            Recover. The weekly review runs tonight at 8 pm.
          </p>
        </div>
      )}

      {pending.map((d) => (
        <StrengthCard key={d} week={week} day={d} session={strength(d)} oneRms={settings.oneRms} />
      ))}

      <div className="grid grid-cols-2 gap-3">
        <Link href="/mat" className="card p-3 text-sm font-semibold">
          + Mat session
          <span className="block text-xs font-normal mt-0.5" style={{ color: "var(--muted)" }}>
            {mats.length} this week
          </span>
        </Link>
        <Link href={`/conditioning/${week}`} className="card p-3 text-sm font-semibold">
          Conditioning
          <span className="block text-xs font-normal mt-0.5" style={{ color: "var(--muted)" }}>
            {condMain ? "✓ done" : getConditioningWeek(week)?.system}
          </span>
        </Link>
      </div>

      {lastReview && (
        <Link href="/review" className="card p-4 flex items-center justify-between">
          <div>
            <p className="label">Weekly review</p>
            <p className="font-semibold mt-0.5">Week {lastReview.week} analysis</p>
          </div>
          <span style={{ color: "var(--accent)" }}>→</span>
        </Link>
      )}
    </div>
  );
}

function Header({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>{subtitle}</p>
    </div>
  );
}

function Toast({ text }: { text: string }) {
  return (
    <div className="rounded-xl px-3 py-2 text-sm font-semibold" style={{ background: "rgba(34,197,94,0.12)", color: "var(--green)" }}>
      ✓ {text}
    </div>
  );
}

function WeekStrip({ week, offset, startDate, sessions }: { week: number; offset: number; startDate: string; sessions: Session[] }) {
  const items = WEEKDAYS.map((label, i) => {
    const p = planForOffset(i);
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
    <div className="grid grid-cols-7 gap-1.5">
      {items.map((it) => {
        const inner = (
          <div
            className="rounded-xl py-2 text-center border"
            style={{
              background: it.isToday ? "rgba(249,115,22,0.12)" : "var(--surface)",
              borderColor: it.isToday ? "var(--accent)" : "var(--border)",
            }}
          >
            <p className="text-[10px] font-semibold" style={{ color: "var(--muted)" }}>{it.label}</p>
            <p className="text-sm font-bold mt-0.5">{it.tag}</p>
            <p className="text-[11px] h-4" style={{ color: it.state === "done" ? "var(--green)" : "var(--amber)" }}>
              {it.state === "done" ? "✓" : it.state === "progress" ? "●" : ""}
            </p>
          </div>
        );
        return it.href ? (
          <Link key={it.label} href={it.href}>{inner}</Link>
        ) : (
          <div key={it.label}>{inner}</div>
        );
      })}
    </div>
  );
}

function StrengthCard({
  week,
  day,
  session,
  oneRms,
  today,
}: {
  week: number;
  day: StrengthDay;
  session?: Session;
  oneRms: Parameters<typeof targetLoad>[1];
  today?: boolean;
}) {
  const list = getDayExercises(week, day);
  const main = list.filter(isMainLift);
  const done = session?.status === "completed";
  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="label">{today ? "Today" : `Catch up · planned ${DAY_INFO[day].weekday}`}</p>
          <h2 className="text-xl font-bold mt-0.5">Day {day}</h2>
          <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>{DAY_INFO[day].focus}</p>
        </div>
        {done && <span className="chip" style={{ color: "var(--green)" }}>✓ Done</span>}
      </div>
      <ul className="space-y-1.5">
        {main.map((ex) => {
          const t = targetLoad(ex, oneRms);
          return (
            <li key={ex.key} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate">{ex.name}</span>
              <span className="flex items-center gap-2 shrink-0">
                <span style={{ color: "var(--muted)" }}>
                  {ex.setsLabel}×{ex.reps}
                  {t ? ` · ${t} kg` : ""}
                </span>
                <VideoLink url={ex.video} compact />
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-xs" style={{ color: "var(--muted)" }}>
        {list.length} exercises · {plannedContacts(week, day)} jump contacts · 60–70 min
      </p>
      <Link href={`/session/${week}/${day}`} className={`btn w-full ${done ? "btn-ghost" : "btn-primary"}`}>
        {done ? "View session" : session ? "Continue session" : "Start session"}
      </Link>
    </div>
  );
}

function ConditioningCard({ week, done }: { week: number; done?: Session }) {
  const c = getConditioningWeek(week)!;
  return (
    <div className="card p-4 space-y-3">
      <div className="flex items-start justify-between">
        <div>
          <p className="label">Today · Conditioning</p>
          <h2 className="text-xl font-bold mt-0.5">{c.system}</h2>
        </div>
        {done && <span className="chip" style={{ color: "var(--green)" }}>✓ Done</span>}
      </div>
      <p className="text-sm">{c.main}</p>
      <p className="text-xs" style={{ color: "var(--muted)" }}>Alternative: {c.alternative}</p>
      <Link href={`/conditioning/${week}`} className={`btn w-full ${done ? "btn-ghost" : "btn-primary"}`}>
        {done ? "View" : "Log conditioning"}
      </Link>
    </div>
  );
}
