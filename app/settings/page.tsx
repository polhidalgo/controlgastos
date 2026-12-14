import { saveSettings } from "@/lib/actions";
import { getSettings } from "@/lib/data";
import { ONE_RM_LABELS, type OneRmKey } from "@/lib/program";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const [{ saved }, settings] = await Promise.all([searchParams, getSettings()]);

  return (
    <div className="space-y-4 animate-slide-up">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
          Target loads are % × these 1RMs, rounded to 2.5 kg. RPE always wins.
        </p>
      </div>
      {saved && (
        <div className="rounded-xl px-3 py-2 text-sm font-semibold" style={{ background: "rgba(34,197,94,0.12)", color: "var(--green)" }}>
          ✓ Saved
        </div>
      )}
      <form action={saveSettings} className="card p-4 space-y-4">
        <label className="block space-y-1">
          <span className="label">Program start (Monday of week 1)</span>
          <input type="date" name="startDate" className="input" defaultValue={settings.startDate} required />
        </label>
        <label className="block space-y-1">
          <span className="label">Bodyweight (kg)</span>
          <input name="bodyweight" className="input" inputMode="decimal" defaultValue={settings.bodyweight ?? ""} />
        </label>
        <div className="space-y-2">
          <p className="label">1RM (kg)</p>
          {(Object.keys(ONE_RM_LABELS) as OneRmKey[]).map((k) => (
            <label key={k} className="flex items-center justify-between gap-3">
              <span className="text-sm">{ONE_RM_LABELS[k]}</span>
              <input
                name={k}
                className="input !w-28 text-right"
                inputMode="decimal"
                placeholder="not set"
                defaultValue={settings.oneRms[k] ?? ""}
              />
            </label>
          ))}
          <p className="text-xs" style={{ color: "var(--muted)" }}>
            No 1RM yet? Work by RPE in week 1, log your loads and estimate it from the Progress page.
          </p>
        </div>
        <button className="btn btn-primary w-full">Save</button>
      </form>
    </div>
  );
}
