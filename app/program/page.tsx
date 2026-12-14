import Link from "next/link";
import { getAllSessions, getSettings } from "@/lib/data";
import { prettyDate, programWeek, todayISO, weekDayDate } from "@/lib/dates";
import { getConditioningWeek, getDayExercises, isMainLift, MESOCYCLES, targetLoad, WEEKS, type StrengthDay } from "@/lib/program";

export const dynamic = "force-dynamic";

export default async function ProgramPage() {
  const [settings, sessions] = await Promise.all([getSettings(), getAllSessions()]);
  const current = programWeek(settings.startDate, todayISO());

  return (
    <div className="space-y-4 animate-slide-up">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Program</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>8 weeks · 3 strength days + conditioning</p>
        </div>
        <Link href="/guide" className="btn btn-ghost !py-2 text-sm">Rules & guide</Link>
      </div>

      {MESOCYCLES.map((m) => {
        const weeks = WEEKS.filter((w) => w.meso === m.name);
        return (
          <section key={m.name} className="space-y-2">
            <div className="pt-2">
              <p className="font-bold" style={{ color: "var(--accent)" }}>{m.name}</p>
              <p className="text-xs" style={{ color: "var(--muted)" }}>Weeks {m.weeks} · {m.goal}</p>
            </div>
            {weeks.map((w) => {
              const isCurrent = w.week === current;
              const status = (d: StrengthDay) => sessions.find((s) => s.kind === "strength" && s.week === w.week && s.day === d);
              const cond = sessions.find((s) => s.kind === "conditioning" && s.week === w.week && s.day === "main");
              const mats = sessions.filter((s) => s.kind === "mat" && s.week === w.week).length;
              return (
                <details key={w.week} open={isCurrent} className="card" style={isCurrent ? { borderColor: "var(--accent)" } : undefined}>
                  <summary className="p-4 flex items-center justify-between cursor-pointer list-none">
                    <div>
                      <p className="font-semibold">
                        Week {w.week} {isCurrent && <span className="chip ml-1" style={{ color: "var(--accent)" }}>Now</span>}
                      </p>
                      <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                        {prettyDate(weekDayDate(settings.startDate, w.week, 0))} – {prettyDate(weekDayDate(settings.startDate, w.week, 6))} · {w.contacts.total} contacts · drops {w.dropHeight.toLowerCase()}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {(["A", "B", "C"] as StrengthDay[]).map((d) => {
                        const s = status(d);
                        return (
                          <span
                            key={d}
                            className="w-6 h-6 rounded-md text-[11px] font-bold flex items-center justify-center"
                            style={
                              s?.status === "completed"
                                ? { background: "var(--green)", color: "#052e12" }
                                : s
                                  ? { background: "var(--amber)", color: "#3b2300" }
                                  : { background: "var(--surface-2)", color: "var(--muted)" }
                            }
                          >
                            {d}
                          </span>
                        );
                      })}
                    </div>
                  </summary>
                  <div className="px-4 pb-4 space-y-2">
                    {(["A", "B", "C"] as StrengthDay[]).map((d) => (
                      <Link key={d} href={`/session/${w.week}/${d}`} className="block rounded-xl p-3" style={{ background: "var(--surface-2)" }}>
                        <div className="flex justify-between text-sm font-semibold">
                          <span>Day {d}</span>
                          <span style={{ color: "var(--muted)" }}>{w.contacts[d]} contacts →</span>
                        </div>
                        <ul className="mt-1 space-y-0.5">
                          {getDayExercises(w.week, d)
                            .filter(isMainLift)
                            .map((ex) => {
                              const t = targetLoad(ex, settings.oneRms);
                              return (
                                <li key={ex.key} className="text-xs flex justify-between gap-2" style={{ color: "var(--muted)" }}>
                                  <span className="truncate">{ex.name}</span>
                                  <span className="shrink-0">
                                    {ex.setsLabel}×{ex.reps}
                                    {t ? ` · ${t} kg` : ""}
                                  </span>
                                </li>
                              );
                            })}
                        </ul>
                      </Link>
                    ))}
                    <Link href={`/conditioning/${w.week}`} className="flex justify-between rounded-xl p-3 text-sm" style={{ background: "var(--surface-2)" }}>
                      <span>
                        <b>Conditioning</b> · {getConditioningWeek(w.week)?.system}
                      </span>
                      <span style={{ color: cond ? "var(--green)" : "var(--muted)" }}>{cond ? "✓" : "→"}</span>
                    </Link>
                    {mats > 0 && <p className="text-xs" style={{ color: "var(--muted)" }}>{mats} mat session{mats > 1 ? "s" : ""} logged</p>}
                  </div>
                </details>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
