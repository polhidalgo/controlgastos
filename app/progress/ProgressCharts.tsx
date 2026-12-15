"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type LiftSeries = { name: string; points: { label: string; date: string; e1rm: number; top: string }[] };
export type WeekPoint = {
  label: string;
  strength: number;
  mat: number;
  conditioning: number;
  contactsDone: number;
  contactsPlanned: number;
  tonnage: number;
};
export type SessionPoint = { label: string; date: string; cmj: number | null; bodyweight: number | null; readiness: string | null };

// Light theme: ink, signal yellow and one blue — the same accents as the rest of the UI.
// The stacked load series use a validated categorical set (≥ 3:1 on white, colour-blind safe): strength blue,
// mat orange, conditioning green — the brand yellow is too light to read as a bar on white.
const C = { ink: "#1e1e1e", yellow: "#f2e52e", blue: "#2f6bff", red: "#f0383b", planned: "#ddd8cb", strength: "#2f6bff", mat: "#d9480f", conditioning: "#0f8a5a" };

/** Even ticks on round numbers (5 or 10 kg, 2 or 5 cm) instead of whatever falls out of min−x / max+x. */
function niceAxis(values: number[], baseStep: number) {
  if (!values.length) return { domain: [0, baseStep] as [number, number], ticks: [0, baseStep] };
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = max - min > baseStep * 8 ? baseStep * 2 : baseStep;
  const lo = Math.floor((min - step / 2) / step) * step;
  const hi = Math.ceil((max + step / 2) / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + 1e-9; t += step) ticks.push(Math.round(t * 10) / 10);
  return { domain: [lo, hi] as [number, number], ticks };
}
const SURFACE = "#ffffff";
const GRID = "#eeeae0";
const AXIS = { stroke: "#d8d3c6", tick: { fill: "#6f6b62", fontSize: 11, fontWeight: 600 } };
const TOOLTIP = {
  contentStyle: { background: "#1e1e1e", border: "none", borderRadius: 14, fontSize: 12, color: "#fff", boxShadow: "0 12px 30px -12px rgba(0,0,0,.5)" },
  labelStyle: { color: "#f2e52e", fontWeight: 800 },
  itemStyle: { color: "#fff" },
  cursor: { fill: "rgba(242,229,46,0.18)", stroke: "#1e1e1e" },
};
const LEGEND = { wrapperStyle: { fontSize: 12, fontWeight: 700 }, iconType: "circle" as const, iconSize: 9, formatter: (v: string) => <span style={{ color: "#1e1e1e", marginRight: 6 }}>{v}</span> };

export default function ProgressCharts({
  lifts,
  weeks,
  sessions,
  showContacts = true,
}: {
  lifts: LiftSeries[];
  weeks: WeekPoint[];
  sessions: SessionPoint[];
  /** Programs without jumps have no contacts to chart. */
  showContacts?: boolean;
}) {
  const [lift, setLift] = useState(lifts[0]?.name ?? "");
  const selected = lifts.find((l) => l.name === lift);
  const hasLoad = weeks.some((w) => w.strength + w.mat + w.conditioning > 0);
  const cmj = sessions.filter((s) => s.cmj != null);
  const bw = sessions.filter((s) => s.bodyweight != null);

  return (
    <div className="space-y-5">
      <ChartCard title="Estimated 1RM" note="Best set of each session · Epley adjusted for RPE">
        {lifts.length === 0 ? (
          <Empty />
        ) : (
          <>
            <div className="flex gap-2 overflow-x-auto pb-3 -mx-1 px-1 [scrollbar-width:none]">
              {lifts.map((l) => (
                <button key={l.name} type="button" onClick={() => setLift(l.name)} className="pill shrink-0 !py-1.5 text-sm" data-active={l.name === lift}>
                  {l.name}
                </button>
              ))}
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={selected?.points ?? []} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" {...AXIS} tickLine={false} />
                <YAxis {...AXIS} tickLine={false} axisLine={false} {...niceAxis((selected?.points ?? []).map((p) => p.e1rm), 5)} unit=" kg" width={70} />
                <Tooltip
                  {...TOOLTIP}
                  formatter={(v, _n, item) => [`${v} kg (${(item?.payload as { top: string }).top})`, "e1RM"]}
                  labelFormatter={(l, p) => `${l} · ${(p?.[0]?.payload as { date?: string })?.date ?? ""}`}
                />
                <Line type="monotone" dataKey="e1rm" stroke={C.ink} strokeWidth={3} dot={{ r: 6, fill: C.yellow, stroke: C.ink, strokeWidth: 2.5 }} activeDot={{ r: 8, fill: C.yellow, stroke: C.ink, strokeWidth: 2.5 }} animationDuration={900} />
              </LineChart>
            </ResponsiveContainer>
          </>
        )}
      </ChartCard>

      <ChartCard title="Weekly training load" note="Session RPE × minutes (AU)">
        {!hasLoad ? (
          <Empty />
        ) : (
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={weeks} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="label" {...AXIS} tickLine={false} />
              <YAxis {...AXIS} tickLine={false} axisLine={false} width={56} />
              <Tooltip {...TOOLTIP} />
              <Legend {...LEGEND} />
              <Bar dataKey="strength" name="Strength" stackId="load" fill={C.strength} stroke={SURFACE} strokeWidth={2} />
              <Bar dataKey="mat" name="Mat" stackId="load" fill={C.mat} stroke={SURFACE} strokeWidth={2} />
              <Bar dataKey="conditioning" name="Conditioning" stackId="load" fill={C.conditioning} stroke={SURFACE} strokeWidth={2} radius={[8, 8, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      {showContacts && (
      <ChartCard title="Jump contacts" note="Logged vs planned per week">
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={weeks} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barGap={2}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="label" {...AXIS} tickLine={false} />
            <YAxis {...AXIS} tickLine={false} axisLine={false} width={56} />
            <Tooltip {...TOOLTIP} />
            <Legend {...LEGEND} />
            <Bar dataKey="contactsPlanned" name="Planned" fill={C.planned} radius={[8, 8, 0, 0]} />
            <Bar dataKey="contactsDone" name="Logged" fill={C.ink} radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
      )}

      <div className="grid md:grid-cols-2 gap-5 [&>*]:min-w-0">
        <ChartCard title="CMJ (cm)" note={showContacts ? "Falling several sessions in a row → cut contacts" : "Falling several sessions in a row → you're tired"}>
          {cmj.length === 0 ? <Empty text="Log CMJ when you start a session." /> : <SmallLine data={cmj} dataKey="cmj" unit=" cm" />}
        </ChartCard>
        <ChartCard title="Bodyweight (kg)">
          {bw.length === 0 ? <Empty text="Log bodyweight when you start a session." /> : <SmallLine data={bw} dataKey="bodyweight" unit=" kg" />}
        </ChartCard>
      </div>
    </div>
  );
}

function SmallLine({ data, dataKey, unit }: { data: SessionPoint[]; dataKey: "cmj" | "bodyweight"; unit: string }) {
  return (
    <ResponsiveContainer width="100%" height={150}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis dataKey="label" {...AXIS} tickLine={false} />
        <YAxis {...AXIS} tickLine={false} axisLine={false} {...niceAxis(data.map((d) => Number(d[dataKey])), 2)} width={56} />
        <Tooltip {...TOOLTIP} formatter={(v) => [`${v}${unit}`, dataKey === "cmj" ? "CMJ" : "Bodyweight"]} />
        <Line type="monotone" dataKey={dataKey} stroke={C.ink} strokeWidth={2.5} dot={{ r: 5, fill: dataKey === "cmj" ? C.yellow : C.blue, stroke: C.ink, strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function ChartCard({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="card p-5 md:p-6">
      <h2 className="text-xl font-extrabold tracking-tight">{title}</h2>
      {note && <p className="text-sm mb-4" style={{ color: "var(--muted)" }}>{note}</p>}
      {children}
    </section>
  );
}

function Empty({ text = "No data yet — log a session first." }: { text?: string }) {
  return (
    <div className="well py-10 flex flex-col items-center gap-2 text-sm font-semibold" style={{ color: "var(--muted)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/art/sphere.webp" alt="" className="w-12" />
      {text}
    </div>
  );
}
