import Link from "next/link";
import { notFound } from "next/navigation";
import { saveConditioning } from "@/lib/actions";
import { getPlannedSession, getSettings } from "@/lib/data";
import { todayISO, weekDayDate } from "@/lib/dates";
import { CONDITIONING_NOTES, getConditioningWeek, PROTOCOLS, TOTAL_WEEKS } from "@/lib/program";
import type { Session } from "@/db/schema";
import VideoLink from "@/app/components/VideoLink";
import { cleanNum } from "@/lib/metrics";

export const dynamic = "force-dynamic";

export default async function ConditioningPage({
  params,
  searchParams,
}: {
  params: Promise<{ week: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const week = Number((await params).week);
  if (!Number.isInteger(week) || week < 1 || week > TOTAL_WEEKS) notFound();
  const { saved } = await searchParams;
  const [settings, main, optional] = await Promise.all([
    getSettings(),
    getPlannedSession("conditioning", week, "main"),
    getPlannedSession("conditioning", week, "optional"),
  ]);
  const c = getConditioningWeek(week)!;
  const codes = new Set([c.main, c.alternative, c.optional].map((s) => s.slice(0, 2)));
  const protocols = PROTOCOLS.filter((p) => codes.has(p.code));
  const saturday = weekDayDate(settings.startDate, week, 5);

  return (
    <div className="space-y-4 animate-slide-up">
      <div className="flex items-center justify-between">
        <Link href="/program" className="text-sm" style={{ color: "var(--muted)" }}>← Program</Link>
        <div className="flex gap-2 text-sm">
          {week > 1 && <Link href={`/conditioning/${week - 1}`} style={{ color: "var(--muted)" }}>‹ W{week - 1}</Link>}
          {week < TOTAL_WEEKS && <Link href={`/conditioning/${week + 1}`} style={{ color: "var(--muted)" }}>W{week + 1} ›</Link>}
        </div>
      </div>
      <div>
        <h1 className="text-2xl font-bold">Conditioning · Week {week}</h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>{c.system} · after lifting or on Saturday, never before strength</p>
      </div>

      {saved && (
        <div className="rounded-xl px-3 py-2 text-sm font-semibold" style={{ background: "rgba(34,197,94,0.12)", color: "var(--green)" }}>
          ✓ {saved === "optional" ? "Optional" : "Main"} session saved
        </div>
      )}

      <div className="card p-4 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="label">Main session</p>
            <p className="font-semibold mt-0.5">{c.main}</p>
            <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>or alternative: {c.alternative}</p>
          </div>
          <VideoLink url={c.video} />
        </div>
        <p className="text-sm pt-1"><span className="label">Optional</span> · {c.optional}</p>
      </div>

      <details className="card p-4">
        <summary className="font-semibold cursor-pointer">Protocol details</summary>
        <div className="space-y-3 mt-3">
          {protocols.map((p) => (
            <div key={p.code} className="text-sm space-y-0.5">
              <div className="flex items-center justify-between">
                <p className="font-semibold">{p.code} · {p.name}</p>
                <VideoLink url={p.video} compact />
              </div>
              <p style={{ color: "var(--muted)" }}>
                Work {p.work} · rest {p.rest} · {p.sets} · {p.intensity}
              </p>
              <p style={{ color: "var(--muted)" }}>{p.equipment} — {p.purpose}</p>
            </div>
          ))}
          <ul className="text-xs space-y-1 pt-2" style={{ color: "var(--muted)" }}>
            {CONDITIONING_NOTES.map((n) => <li key={n}>• {n}</li>)}
          </ul>
        </div>
      </details>

      <LogForm week={week} day="main" title="Log main session" options={[c.main, c.alternative]} session={main} defaultDate={saturday} />
      <LogForm week={week} day="optional" title="Log optional session" options={[c.optional]} session={optional} defaultDate={todayISO()} />
    </div>
  );
}

function LogForm({
  week,
  day,
  title,
  options,
  session,
  defaultDate,
}: {
  week: number;
  day: "main" | "optional";
  title: string;
  options: string[];
  session?: Session;
  defaultDate: string;
}) {
  return (
    <form action={saveConditioning} className="card p-4 space-y-3">
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="day" value={day} />
      <div className="flex items-center justify-between">
        <p className="font-semibold">{title}</p>
        {session && <span className="chip" style={{ color: "var(--green)" }}>✓ Logged</span>}
      </div>
      <label className="block space-y-1">
        <span className="label">What you did</span>
        <select name="protocol" className="input" defaultValue={session?.protocol ?? options[0]}>
          {[...new Set([...options, ...(session?.protocol && !options.includes(session.protocol) ? [session.protocol] : [])])].map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
          <option value="Other">Other (describe in notes)</option>
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="label">Date</span>
          <input type="date" name="date" className="input" defaultValue={session?.date ?? defaultDate} />
        </label>
        <label className="space-y-1">
          <span className="label">Minutes</span>
          <input name="durationMin" className="input" inputMode="numeric" defaultValue={session?.durationMin ?? ""} />
        </label>
        <label className="space-y-1">
          <span className="label">Avg HR</span>
          <input name="avgHr" className="input" inputMode="numeric" defaultValue={session?.avgHr ?? ""} />
        </label>
        <label className="space-y-1">
          <span className="label">Max HR</span>
          <input name="maxHr" className="input" inputMode="numeric" defaultValue={session?.maxHr ?? ""} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="label">RPE (1–10)</span>
        <input name="sessionRpe" className="input" inputMode="decimal" defaultValue={cleanNum(session?.sessionRpe) ?? ""} />
      </label>
      <label className="block space-y-1">
        <span className="label">Notes</span>
        <textarea name="notes" className="input" rows={2} placeholder="Machine, splits, how it felt…" defaultValue={session?.notes ?? ""} />
      </label>
      <button className="btn btn-primary w-full">{session ? "Update" : "Save"}</button>
    </form>
  );
}
