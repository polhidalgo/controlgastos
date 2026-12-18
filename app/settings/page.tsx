import { saveSettings } from "@/lib/actions";
import { getSettings } from "@/lib/data";
import { getActiveProgram } from "@/lib/active-program";
import { sourceText } from "@/lib/one-rm";
import { PageHeader, Poster, Toast } from "../components/ui";

export const dynamic = "force-dynamic";

const UNIT_HINT: Record<string, string> = { kg: "kg", "+kg": "kg added on the belt", "kg/hand": "kg per dumbbell" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ saved?: string; error?:string }> }) {
  const [{ saved,error }, settings, program] = await Promise.all([searchParams, getSettings(), getActiveProgram()]);

  return (
    <div className="space-y-7">
      <PageHeader title="Settings" badge="⚙️ Your numbers" lead="Target loads are % × these 1RMs, rounded to 2.5 kg. They only go up — from your sets or by hand. RPE always wins." />
      {error && <p role="alert">{error==="history" ? "Start date locked because this program has sessions or reviews. Create a new program to change its calendar." : "Choose a Monday and check that the same program is active."}</p>}
      {saved && <Toast text="Saved" />}
      <div className="grid gap-5 md:grid-cols-[1.3fr_1fr] items-start [&>*]:min-w-0">
      <form action={saveSettings} className="card p-5 md:p-7 space-y-5">
        <input type="hidden" name="programId" value={program.id}/>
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
        <div className="space-y-3">
          <p className="text-xl font-extrabold tracking-tight pt-2">1RM</p>
          {program.lifts.map((lift) => {
            const k = lift.key;
            const info = settings.oneRmInfo[k];
            return (
              <label key={k} className="block">
                <span className="flex items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="font-semibold block">{lift.name}</span>
                    <span className="block text-xs" style={{ color: "var(--muted)" }}>{UNIT_HINT[lift.unit] ?? lift.unit}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {lift.unit === "+kg" && <span className="font-bold" style={{ color: "var(--muted)" }}>+</span>}
                    <input name={k} className="input !w-24 text-right" inputMode="decimal" placeholder="not set" defaultValue={info.value ?? ""} />
                  </span>
                </span>
                {info.source === "auto" && info.auto && (
                  <span className="block text-xs mt-1 font-semibold" style={{ color: "#0b7a4f" }}>
                    ↑ From your sets · {sourceText(info.auto)}
                    {info.manual != null ? ` (you had ${info.manual})` : ""}
                  </span>
                )}
              </label>
            );
          })}
          <p className="text-xs pt-1" style={{ color: "var(--muted)" }}>
            Your 1RMs go up on their own when a done set estimates higher (Epley with reps in reserve; weightlifting by reps only). A weaker day never lowers them. To reset one, type a new number: sets saved before that stop counting.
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
