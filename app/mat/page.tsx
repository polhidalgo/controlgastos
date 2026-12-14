import { PageHeader, Poster } from "../components/ui";
import { deleteSession, saveMatSession } from "@/lib/actions";
import { getSessionById, getSettings } from "@/lib/data";
import { todayISO } from "@/lib/dates";
import { MAT_TYPES } from "@/lib/program";
import { cleanNum } from "@/lib/metrics";

export const dynamic = "force-dynamic";

export default async function MatPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const { id } = await searchParams;
  const [settings, existing] = await Promise.all([getSettings(), id ? getSessionById(id) : Promise.resolve(undefined)]);
  const session = existing?.kind === "mat" ? existing : undefined;

  return (
    <div className="space-y-7">
      <PageHeader
        back={{ href: "/", label: "Today" }}
        title={session ? "Edit mat" : "Mat session"}
        badge="🥋 Log it"
        lead="Mat load (RPE × minutes) goes into the weekly review."
      />
      <div className="grid gap-5 md:grid-cols-[1fr_1.2fr] items-start [&>*]:min-w-0">
      <div className="card p-2.5 hidden md:block">
        <Poster tone="ink" art="medball" eyebrow="Mat day" title="Rounds count." sub="No-Gi, Gi, wrestling, open mat or drilling — every minute on the mat is training load." height={420} artSize={220} />
      </div>
      <div className="space-y-4">
      <form action={saveMatSession} className="card p-5 space-y-4">
        <input type="hidden" name="startDate" value={settings.startDate} />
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
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1">
            <span className="label">Date</span>
            <input type="date" name="date" className="input" defaultValue={session?.date ?? todayISO()} />
          </label>
          <label className="space-y-1">
            <span className="label">Minutes</span>
            <input name="durationMin" className="input" inputMode="numeric" defaultValue={session?.durationMin ?? 60} />
          </label>
        </div>
        <label className="block space-y-1">
          <span className="label">RPE (1–10)</span>
          <input name="sessionRpe" className="input" inputMode="decimal" placeholder="How hard were the rounds?" defaultValue={cleanNum(session?.sessionRpe) ?? ""} />
        </label>
        <label className="block space-y-1">
          <span className="label">Notes</span>
          <textarea name="notes" className="input" rows={3} placeholder="Rounds, partners, injuries…" defaultValue={session?.notes ?? ""} />
        </label>
        <button className="btn btn-yellow w-full text-lg">Save</button>
      </form>
      {session && (
        <form action={deleteSession.bind(null, session.id, "/progress")}>
          <button className="w-full text-xs font-bold" style={{ color: "var(--red)" }}>Delete this mat session</button>
        </form>
      )}
      </div>
      </div>
    </div>
  );
}
