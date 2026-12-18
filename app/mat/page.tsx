import Link from "next/link";
import { Arrow, PageHeader, Poster, Toast } from "../components/ui";
import RpePicker from "../components/RpePicker";
import ConfirmDelete from "../components/ConfirmDelete";
import HeartRatePanel from "../components/HeartRatePanel";
import { getActiveProgram } from "@/lib/active-program";
import { notFound } from "next/navigation";
import { deleteSession, saveMatSession } from "@/lib/actions";
import { getAllSessions, getSessionById, getSettings } from "@/lib/data";
import { prettyDate, todayISO } from "@/lib/dates";
import { MAT_TYPES } from "@/lib/program-model";
import { cleanNum, heartRateData } from "@/lib/metrics";

export const dynamic = "force-dynamic";

const IMPORTED: Record<string, string> = {
  created: "Imported from Zepp — rate the RPE below",
  merged: "Heart rate added to the mat session you logged",
  updated: "Workout updated from Zepp",
};

export default async function MatPage({ searchParams }: { searchParams: Promise<{ id?: string; imported?: string; error?:string }> }) {
  const { id, imported,error } = await searchParams;
  const program=await getActiveProgram();
  const [settings, existing, all] = await Promise.all([getSettings(), id ? getSessionById(id) : Promise.resolve(undefined), getAllSessions()]);
  const recent = all.filter((s) => s.kind === "mat" && s.id !== id).slice(0, 8);
  const session = existing?.kind === "mat" ? existing : undefined;
  if (id && session?.programId!==program.id) notFound();
  const hr = session ? heartRateData(session, settings.maxHr) : null;

  return (
    <div className="space-y-7">
      <PageHeader
        back={{ href: "/", label: "Today" }}
        title={session ? "Mat session" : "Log mat"}
        badge={session ? `🥋 ${prettyDate(session.date)}` : "🥋 Rounds count"}
        lead="Mat load (RPE × minutes) goes into the weekly review."
        right={
          session ? (
            <Link href="/mat" className="btn btn-outline btn-sm">+ New mat session</Link>
          ) : (
            <Link href="/import" className="btn btn-outline btn-sm">⌚ Import from Zepp</Link>
          )
        }
      />
      {error && <p role="alert">Session changed or date is outside the active program. Check the original session before saving.</p>}
      {imported && IMPORTED[imported] && <Toast text={IMPORTED[imported]} />}
      <div className="grid gap-5 md:grid-cols-[1fr_1.2fr] items-start [&>*]:min-w-0">
      {hr ? (
        <HeartRatePanel data={hr} />
      ) : (
      <div className="card p-2.5 hidden md:block">
        <Poster tone="ink" art="medball" eyebrow="Mat day" title="Rounds count." sub="No-Gi, Gi, wrestling, open mat or drilling — every minute on the mat is training load." height={420} artSize={220} />
      </div>
      )}
      <div className="space-y-4">
      <form action={saveMatSession} className="card p-5 space-y-4">
        <input type="hidden" name="programId" value={program.id} />
        <input type="hidden" name="externalId" value={session?.externalId ?? ""}/>
        {session && <input type="hidden" name="id" value={session.id} />}
        <fieldset className="space-y-2">
          <legend className="label mb-2">Type</legend>
          <div className="flex flex-wrap gap-2">
            {MAT_TYPES.map((t) => (
              <label key={t} className="cursor-pointer">
                <input type="radio" name="protocol" value={t} defaultChecked={(session?.protocol ?? "No-Gi") === t} className="peer sr-only" />
                <span className="pill peer-checked:bg-[var(--ink)] peer-checked:text-white peer-focus-visible:ring-4 peer-focus-visible:ring-[var(--yellow)]">{t}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="field-row grid grid-cols-2 gap-2 [&>*]:min-w-0">
          <label className="space-y-1">
            <span className="label">Date</span>
            <input type="date" name="date" readOnly={!!session?.externalId} className="input" defaultValue={session?.date ?? todayISO()} />
          </label>
          <label className="space-y-1">
            <span className="label">Minutes</span>
            <input name="durationMin" className="input" inputMode="numeric" defaultValue={session?.durationMin ?? 60} />
          </label>
        </div>
        <RpePicker name="sessionRpe" label="How hard were the rounds?" defaultValue={cleanNum(session?.sessionRpe)} />
        <label className="block space-y-1">
          <span className="label">Notes</span>
          <textarea name="notes" className="input" rows={3} placeholder="Rounds, partners, injuries…" defaultValue={session?.notes ?? ""} />
        </label>
        <button className="btn btn-yellow w-full text-lg">{session ? "Update" : "Save"}</button>
      </form>
      {session && <ConfirmDelete action={deleteSession.bind(null, session.id, "/mat")} label="Delete this mat session" />}
      {recent.length > 0 && (
        <section className="card p-5">
          <p className="text-lg font-extrabold tracking-tight mb-2">Recent mat sessions</p>
          <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
            {recent.map((m) => (
              <li key={m.id}>
                <Link href={`/mat?id=${m.id}`} className="flex items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="block font-bold truncate">
                      {m.protocol ?? "Mat"}
                      {m.source ? " ⌚" : ""}
                    </span>
                    <span className="block text-xs" style={{ color: "var(--muted)" }}>
                      {prettyDate(m.date)} · {m.durationMin ?? "?"} min{m.sessionRpe != null ? ` · RPE ${cleanNum(m.sessionRpe)}` : " · no RPE"}
                      {m.avgHr ? ` · avg ${m.avgHr} bpm` : ""}
                    </span>
                  </span>
                  <Arrow />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      </div>
      </div>
    </div>
  );
}
