import { saveSettings } from "@/lib/actions";
import { getSettings } from "@/lib/data";
import { ONE_RM_LABELS, type OneRmKey } from "@/lib/program";
import { PageHeader, Poster, Toast } from "../components/ui";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const [{ saved }, settings] = await Promise.all([searchParams, getSettings()]);

  return (
    <div className="space-y-7">
      <PageHeader title="Settings" badge="⚙️ Your numbers" lead="Target loads are % × these 1RMs, rounded to 2.5 kg. RPE always wins." />
      {saved && <Toast text="Saved" />}
      <div className="grid gap-5 md:grid-cols-[1.3fr_1fr] items-start [&>*]:min-w-0">
      <form action={saveSettings} className="card p-5 md:p-7 space-y-5">
        <label className="block space-y-1">
          <span className="label">Program start (Monday of week 1)</span>
          <input type="date" name="startDate" className="input" defaultValue={settings.startDate} required />
        </label>
        <label className="block space-y-1">
          <span className="label">Bodyweight (kg)</span>
          <input name="bodyweight" className="input" inputMode="decimal" defaultValue={settings.bodyweight ?? ""} />
        </label>
        <label className="block space-y-1">
          <span className="label">Max heart rate (bpm)</span>
          <input name="maxHr" className="input" inputMode="numeric" placeholder="e.g. 189" defaultValue={settings.maxHr ?? ""} />
          <span className="block text-xs" style={{ color: "var(--muted)" }}>Heart-rate zones of imported Zepp workouts are % of this.</span>
        </label>
        <div className="space-y-2.5">
          <p className="text-xl font-extrabold tracking-tight pt-2">1RM (kg)</p>
          {(Object.keys(ONE_RM_LABELS) as OneRmKey[]).map((k) => (
            <label key={k} className="flex items-center justify-between gap-3">
              <span className="font-semibold">{ONE_RM_LABELS[k]}</span>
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
        <button className="btn btn-yellow w-full text-lg">Save</button>
      </form>
      <div className="card p-2.5 hidden md:block">
        <Poster tone="sky" art="plate" eyebrow="Loads" title="% × 1RM" sub="Change a 1RM and every target load in the program updates." height={360} artSize={200} />
      </div>
      </div>
    </div>
  );
}
