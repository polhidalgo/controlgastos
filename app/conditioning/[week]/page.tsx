import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteSession, saveConditioning } from "@/lib/actions";
import { getPlannedSession, getSettings } from "@/lib/data";
import { todayISO, weekDayDate } from "@/lib/dates";
import { getActiveProgram } from "@/lib/active-program";
import { WEEKDAY_NAMES } from "@/lib/program-model";
import type { Session } from "@/db/schema";
import VideoLink from "@/app/components/VideoLink";
import { cleanNum, heartRateData } from "@/lib/metrics";
import HeartRatePanel from "@/app/components/HeartRatePanel";
import RpePicker from "@/app/components/RpePicker";
import ConfirmDelete from "@/app/components/ConfirmDelete";
import { Arrow, CheckItem, Chevron, PageHeader, Poster, Toast } from "@/app/components/ui";

export const dynamic = "force-dynamic";

export default async function ConditioningPage({
  params,
  searchParams,
}: {
  params: Promise<{ week: string }>;
  searchParams: Promise<{ saved?: string; error?:string }>;
}) {
  const week = Number((await params).week);
  const program = await getActiveProgram();
  const c = Number.isInteger(week) && week >= 1 && week <= program.weeks ? program.conditioningWeek(week) : undefined;
  if (!c) notFound();
  const W = program.weeks;
  const { saved,error } = await searchParams;
  const [settings, main, optional] = await Promise.all([
    getSettings(),
    getPlannedSession("conditioning", week, "main", program.id),
    getPlannedSession("conditioning", week, "optional", program.id),
  ]);
  const codes = new Set([c.main, c.alternative, c.optional].map((s) => s.slice(0, 2)));
  const protocols = program.def.protocols.filter((p) => codes.has(p.code));
  const condNotes = program.guide("Conditioning").map((g) => g.text);
  // Default date: today when it falls in this program week, otherwise the planned conditioning day.
  const today = todayISO();
  const inWeek = today >= weekDayDate(settings.startDate, week, 0) && today <= weekDayDate(settings.startDate, week, 6);
  const condOffset = program.conditioningOffset;
  const defaultDate = inWeek ? today : weekDayDate(settings.startDate, week, condOffset >= 0 ? condOffset : 5);
  const condDay = condOffset >= 0 ? `on ${WEEKDAY_NAMES[condOffset]}` : "on another day";

  return (
    <div className="space-y-7">
      <PageHeader
        back={{ href: "/program", label: "Program" }}
        title="Conditioning"
        badge={`Week ${week}`}
        lead={`${c.system} — after lifting or ${condDay}, never before strength.`}
        right={
          <div className="flex flex-wrap gap-2">
            <Link href="/import?target=conditioning-main" className="btn btn-outline btn-sm">⌚ Import from Zepp</Link>
            {week > 1 && <Link href={`/conditioning/${week - 1}`} className="pill"><Arrow dir="left" /> W{week - 1}</Link>}
            {week < W && <Link href={`/conditioning/${week + 1}`} className="pill">W{week + 1} <Arrow /></Link>}
          </div>
        }
      />

      {error && <p role="alert">Session changed or date belongs to another week. Review the slot before saving.</p>}
      {saved && <Toast text={`${saved === "optional" ? "Optional" : "Main"} session saved`} />}

      <div className="grid gap-5 md:grid-cols-[1.25fr_1fr] items-start stagger [&>*]:min-w-0">
        <article className="card p-2.5">
          <Poster tone="pink" art="coil" tag="Main" eyebrow={c.system} title={c.main.split(" · ")[0]} sub={c.main.split(" · ").slice(1).join(" · ") || undefined} height={240} artSize={170} />
          <div className="p-3 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm"><span className="font-extrabold">Alternative:</span> <span style={{ color: "var(--muted)" }}>{c.alternative}</span></p>
              <VideoLink url={c.video} />
            </div>
            <p className="text-sm"><span className="font-extrabold">Optional:</span> <span style={{ color: "var(--muted)" }}>{c.optional}</span></p>
          </div>
        </article>

        <details className="card group p-5 self-start" open>
          <summary className="flex items-center justify-between cursor-pointer list-none">
            <span className="text-xl font-extrabold tracking-tight">Protocol details</span>
            <span className="w-8 h-8 rounded-full border-2 flex items-center justify-center transition-transform group-open:rotate-180" style={{ borderColor: "var(--ink)" }}><Chevron /></span>
          </summary>
          <div className="space-y-4 mt-4">
            {protocols.map((p) => (
              <div key={p.code} className="well p-3.5 text-sm space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-extrabold"><span className="badge-black !text-xs !px-2 !py-0.5 mr-1.5">{p.code}</span>{p.name}</p>
                  <VideoLink url={p.video} compact />
                </div>
                <p style={{ color: "var(--muted)" }}>Work {p.work} · rest {p.rest} · {p.sets} · {p.intensity}</p>
                <p style={{ color: "var(--muted)" }}>{p.equipment} — {p.purpose}</p>
              </div>
            ))}
            <ul className="space-y-1.5">
              {condNotes.map((n, i) => <CheckItem key={i} muted>{n}</CheckItem>)}
            </ul>
          </div>
        </details>
      </div>

      <div className="grid gap-5 md:grid-cols-2 [&>*]:min-w-0">
      {[main, optional].map((s) => {
        const hr = s ? heartRateData(s, settings.maxHr) : null;
        return hr ? <HeartRatePanel key={s!.id} data={hr} title={`Heart rate · ${s!.day === "optional" ? "optional" : "main"} session`} /> : null;
      })}
      <LogForm programId={program.id} week={week} day="main" title="Log main session" options={[c.main, c.alternative]} session={main} defaultDate={defaultDate} />
      <LogForm programId={program.id} week={week} day="optional" title="Log optional session" options={[c.optional]} session={optional} defaultDate={!inWeek && program.optionalConditioningOffset>=0 ? weekDayDate(program.startDate,week,program.optionalConditioningOffset) : defaultDate} />
      </div>
    </div>
  );
}

function LogForm({
  programId,
  week,
  day,
  title,
  options,
  session,
  defaultDate,
}: {
  programId:string;
  week: number;
  day: "main" | "optional";
  title: string;
  options: string[];
  session?: Session;
  defaultDate: string;
}) {
  return (
    <div className="space-y-1">
    <form action={saveConditioning} className={`card p-5 space-y-4 ${day === "main" && !session ? "card-featured" : ""}`}>
      <input type="hidden" name="programId" value={programId}/>
      <input type="hidden" name="id" value={session?.id ?? ""}/>
      <input type="hidden" name="externalId" value={session?.externalId ?? ""}/>
      <input type="hidden" name="week" value={week} />
      <input type="hidden" name="day" value={day} />
      <div className="flex items-center justify-between">
        <p className="text-xl font-extrabold tracking-tight">{title}</p>
        {session && <span className="badge-new" style={{ background: "var(--ink)" }}>✓ Logged</span>}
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
      <div className="field-row grid grid-cols-2 gap-2 [&>*]:min-w-0">
        <label className="space-y-1">
          <span className="label">Date</span>
          <input type="date" name="date" readOnly={!!session?.externalId} className="input" defaultValue={session?.date ?? defaultDate} />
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
      <RpePicker name="sessionRpe" defaultValue={cleanNum(session?.sessionRpe)} />
      <label className="block space-y-1">
        <span className="label">Notes</span>
        <textarea name="notes" className="input" rows={2} placeholder="Machine, splits, how it felt…" defaultValue={session?.notes ?? ""} />
      </label>
      <button className={`btn w-full ${day === "main" ? "btn-yellow" : "btn-primary"}`}>{session ? "Update" : "Save"}</button>
    </form>
    {session && <ConfirmDelete action={deleteSession.bind(null, session.id, `/conditioning/${week}`)} label={`Delete ${day} session`} />}
    </div>
  );
}
