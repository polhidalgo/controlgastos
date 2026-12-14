"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type HeartRateData = {
  device: string | null;
  durationMin: number | null;
  avgHr: number | null;
  maxHr: number | null;
  minHr: number | null;
  calories: number | null;
  trainingEffect: number | null;
  anaerobicEffect: number | null;
  trainingLoad: number | null;
  trimp: number | null;
  zones: number[] | null; // seconds [below Z1, Z1..Z5]
  series: [number, number][] | null;
  zoneMax: number | null;
};

// Ordinal one-hue ramp (light → dark = easy → hard); "below Z1" stays neutral.
const ZONE_COLORS = ["#ddd8cb", "#84b9f3", "#519ced", "#257de0", "#1b64be", "#0e3d7e"];
const ZONE_LABELS = ["< Z1", "Z1", "Z2", "Z3", "Z4", "Z5"];

export default function HeartRatePanel({ data, title = "Heart rate" }: { data: HeartRateData; title?: string }) {
  const total = (data.zones ?? []).reduce((a, b) => a + b, 0);
  const points = (data.series ?? []).map(([t, bpm]) => ({ min: Math.round((t / 60) * 10) / 10, bpm }));
  const stats = [
    { label: "Avg HR", value: data.avgHr, unit: "bpm" },
    { label: "Max HR", value: data.maxHr, unit: "bpm" },
    { label: "Min HR", value: data.minHr, unit: "bpm" },
    { label: "Calories", value: data.calories, unit: "kcal" },
    { label: "TRIMP", value: data.trimp, unit: "" },
    { label: "Training effect", value: data.trainingEffect != null ? `${data.trainingEffect}${data.anaerobicEffect != null ? ` / ${data.anaerobicEffect}` : ""}` : null, unit: "" },
  ].filter((s) => s.value != null);

  return (
    <section className="card p-5 space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xl font-extrabold tracking-tight">{title}</p>
          <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
            {data.device ?? "Zepp"} · {data.durationMin} min{data.trainingLoad != null ? ` · Zepp load ${data.trainingLoad}` : ""}
          </p>
        </div>
        <span className="badge-yellow">⌚ Imported</span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="well p-3">
            <p className="text-xl font-extrabold tabular-nums leading-none">
              {s.value}
              {s.unit && <span className="text-xs font-bold ml-0.5" style={{ color: "var(--muted)" }}>{s.unit}</span>}
            </p>
            <p className="text-[11px] font-bold mt-1" style={{ color: "var(--muted)" }}>{s.label}</p>
          </div>
        ))}
      </div>

      {total > 0 && (
        <div className="space-y-2">
          <p className="label">Time in zones{data.zoneMax ? ` (% of ${data.zoneMax} bpm)` : ""}</p>
          <div className="flex h-4 rounded-full overflow-hidden gap-[2px]" style={{ background: "var(--surface)" }}>
            {data.zones!.map((sec, z) =>
              sec > 0 ? <span key={z} title={`${ZONE_LABELS[z]}: ${Math.round(sec / 60)} min`} style={{ width: `${(sec / total) * 100}%`, background: ZONE_COLORS[z] }} /> : null,
            )}
          </div>
          <ul className="grid grid-cols-3 gap-x-3 gap-y-1 text-xs">
            {data.zones!.map((sec, z) => (
              <li key={z} className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: ZONE_COLORS[z] }} />
                <span className="font-bold">{ZONE_LABELS[z]}</span>
                <span className="tabular-nums" style={{ color: "var(--muted)" }}>{Math.round(sec / 60)} min</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {points.length > 1 && (
        <ResponsiveContainer width="100%" height={170}>
          <LineChart data={points} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
            <CartesianGrid stroke="#eeeae0" vertical={false} />
            <XAxis dataKey="min" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(m) => `${Math.round(m)}′`} tick={{ fill: "#6f6b62", fontSize: 11 }} stroke="#d8d3c6" tickLine={false} />
            <YAxis domain={[(lo: number) => Math.floor(lo / 10) * 10, (hi: number) => Math.ceil(hi / 10) * 10]} tick={{ fill: "#6f6b62", fontSize: 11 }} axisLine={false} tickLine={false} width={50} />
            <Tooltip
              contentStyle={{ background: "#1e1e1e", border: "none", borderRadius: 12, color: "#fff", fontSize: 12 }}
              labelFormatter={(m) => `${m} min`}
              formatter={(v) => [`${v} bpm`, "Heart rate"]}
            />
            <Line type="monotone" dataKey="bpm" stroke="#1e1e1e" strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </section>
  );
}
