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

// Dark-mode categorical slots (validated against the #18181a surface)
const C = { blue: "#338ced", orange: "#e76624", aqua: "#00a888", planned: "#52525b" };
const AXIS = { stroke: "#3f3f46", tick: { fill: "#8a8a93", fontSize: 11 } };
const TOOLTIP = {
  contentStyle: { background: "#202023", border: "1px solid #2a2a2e", borderRadius: 10, fontSize: 12, color: "#f4f4f5" },
  labelStyle: { color: "#f4f4f5", fontWeight: 600 },
  itemStyle: { color: "#d4d4d8" },
  cursor: { fill: "rgba(255,255,255,0.04)", stroke: "#52525b" },
};

export default function ProgressCharts({ lifts, weeks, sessions }: { lifts: LiftSeries[]; weeks: WeekPoint[]; sessions: SessionPoint[] }) {
  const [lift, setLift] = useState(lifts[0]?.name ?? "");
  const selected = lifts.find((l) => l.name === lift);
  const hasLoad = weeks.some((w) => w.strength + w.mat + w.conditioning > 0);
  const cmj = sessions.filter((s) => s.cmj != null);
  const bw = sessions.filter((s) => s.bodyweight != null);

  return (
    <div className="space-y-4">
      <ChartCard title="Estimated 1RM" note="Best set of each session · Epley adjusted for RPE">
        {lifts.length === 0 ? (
          <Empty />
        ) : (
          <>
            <div className="flex gap-1.5 overflow-x-auto pb-2 -mx-1 px-1">
              {lifts.map((l) => (
                <button
                  key={l.name}
                  type="button"
                  onClick={() => setLift(l.name)}
                  className="chip shrink-0 !py-1"
                  style={l.name === lift ? { background: "rgba(51,140,237,0.15)", color: C.blue, borderColor: C.blue } : undefined}
                >
                  {l.name}
                </button>
              ))}
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={selected?.points ?? []} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid stroke="#26262a" vertical={false} />
                <XAxis dataKey="label" {...AXIS} tickLine={false} />
                <YAxis {...AXIS} tickLine={false} axisLine={false} domain={[(min: number) => Math.floor(min - 5), (max: number) => Math.ceil(max + 5)]} unit=" kg" width={70} />
                <Tooltip
                  {...TOOLTIP}
                  formatter={(v, _n, item) => [`${v} kg (${(item?.payload as { top: string }).top})`, "e1RM"]}
                  labelFormatter={(l, p) => `${l} · ${(p?.[0]?.payload as { date?: string })?.date ?? ""}`}
                />
                <Line type="monotone" dataKey="e1rm" stroke={C.blue} strokeWidth={2} dot={{ r: 4, fill: C.blue, stroke: "#18181a", strokeWidth: 2 }} activeDot={{ r: 6 }} />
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
              <CartesianGrid stroke="#26262a" vertical={false} />
              <XAxis dataKey="label" {...AXIS} tickLine={false} />
              <YAxis {...AXIS} tickLine={false} axisLine={false} width={56} />
              <Tooltip {...TOOLTIP} />
              <Legend wrapperStyle={{ fontSize: 12, color: "#d4d4d8" }} iconType="circle" iconSize={8} />
              <Bar dataKey="strength" name="Strength" stackId="load" fill={C.blue} stroke="#18181a" strokeWidth={2} />
              <Bar dataKey="mat" name="Mat" stackId="load" fill={C.orange} stroke="#18181a" strokeWidth={2} />
              <Bar dataKey="conditioning" name="Conditioning" stackId="load" fill={C.aqua} stroke="#18181a" strokeWidth={2} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      <ChartCard title="Jump contacts" note="Logged vs planned per week">
        <ResponsiveContainer width="100%" height={190}>
          <BarChart data={weeks} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barGap={2}>
            <CartesianGrid stroke="#26262a" vertical={false} />
            <XAxis dataKey="label" {...AXIS} tickLine={false} />
            <YAxis {...AXIS} tickLine={false} axisLine={false} width={56} />
            <Tooltip {...TOOLTIP} />
            <Legend wrapperStyle={{ fontSize: 12, color: "#d4d4d8" }} iconType="circle" iconSize={8} />
            <Bar dataKey="contactsPlanned" name="Planned" fill={C.planned} radius={[4, 4, 0, 0]} />
            <Bar dataKey="contactsDone" name="Logged" fill={C.blue} radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <div className="grid md:grid-cols-2 gap-4">
        <ChartCard title="CMJ (cm)" note="Falling several sessions in a row → cut contacts">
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
        <CartesianGrid stroke="#26262a" vertical={false} />
        <XAxis dataKey="label" {...AXIS} tickLine={false} />
        <YAxis {...AXIS} tickLine={false} axisLine={false} domain={[(min: number) => Math.floor(min - 2), (max: number) => Math.ceil(max + 2)]} width={56} />
        <Tooltip {...TOOLTIP} formatter={(v) => [`${v}${unit}`, dataKey === "cmj" ? "CMJ" : "Bodyweight"]} />
        <Line type="monotone" dataKey={dataKey} stroke={C.blue} strokeWidth={2} dot={{ r: 4, fill: C.blue, stroke: "#18181a", strokeWidth: 2 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

function ChartCard({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h2 className="font-bold">{title}</h2>
      {note && <p className="text-xs mb-3" style={{ color: "var(--muted)" }}>{note}</p>}
      {children}
    </section>
  );
}

function Empty({ text = "No data yet — log a session first." }: { text?: string }) {
  return <p className="text-sm py-6 text-center" style={{ color: "var(--muted)" }}>{text}</p>;
}
