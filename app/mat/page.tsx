import Link from "next/link";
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
    <div className="space-y-4 animate-slide-up">
      <Link href="/" className="text-sm" style={{ color: "var(--muted)" }}>← Today</Link>
      <div>
        <h1 className="text-2xl font-bold">{session ? "Edit mat session" : "Log mat session"}</h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
          Mat load (RPE × minutes) goes into the weekly review.
        </p>
      </div>
      <form action={saveMatSession} className="card p-4 space-y-3">
        <input type="hidden" name="startDate" value={settings.startDate} />
        {session && <input type="hidden" name="id" value={session.id} />}
        <label className="block space-y-1">
          <span className="label">Type</span>
          <select name="protocol" className="input" defaultValue={session?.protocol ?? "No-Gi"}>
            {MAT_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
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
        <button className="btn btn-primary w-full">Save</button>
      </form>
      {session && (
        <form action={deleteSession.bind(null, session.id, "/progress")}>
          <button className="w-full text-xs" style={{ color: "var(--red)" }}>Delete this mat session</button>
        </form>
      )}
    </div>
  );
}
