"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
  Legend,
} from "recharts";

interface DataPoint {
  month: string;
  variableTotal: number;
  fixedTotal: number;
  monthlyBudget: number;
}

interface Props {
  data: DataPoint[];
}

function CustomTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name: string; value: number; fill: string }[];
  label?: string;
}) {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-xl px-3 py-2 text-xs" style={{ background: "#1a1a1a", border: "1px solid #2a2a2a" }}>
        <p className="text-zinc-400 mb-1 font-medium">{label}</p>
        {payload.map((p) => (
          <div key={p.name} className="flex justify-between gap-4">
            <span style={{ color: p.fill }}>{p.name}</span>
            <span className="text-white font-semibold">${Number(p.value).toFixed(2)}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
}

export default function MonthlyComparisonChart({ data }: Props) {
  const hasData = data.some((d) => d.variableTotal > 0 || d.fixedTotal > 0);

  if (!hasData) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-zinc-600">
        Sin datos suficientes
      </div>
    );
  }

  const maxBudget = Math.max(...data.map((d) => d.monthlyBudget));

  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }} barSize={14}>
        <CartesianGrid stroke="#2a2a2a" strokeDasharray="4 4" vertical={false} />
        <XAxis
          dataKey="month"
          tick={{ fill: "#71717a", fontSize: 10 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: "#71717a", fontSize: 10 }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(v) => `$${v}`}
          domain={[0, Math.ceil(maxBudget * 1.1)]}
        />
        <Tooltip content={<CustomTooltip />} cursor={{ fill: "rgba(255,255,255,0.03)" }} />
        <Legend
          wrapperStyle={{ fontSize: 10, color: "#71717a", paddingTop: 8 }}
          formatter={(val) => <span style={{ color: "#71717a" }}>{val}</span>}
        />
        <ReferenceLine
          y={maxBudget}
          stroke="#3b82f6"
          strokeDasharray="4 4"
          label={{ value: "Presupuesto", position: "right", fill: "#3b82f6", fontSize: 9 }}
        />
        <Bar dataKey="fixedTotal" name="Fijos" stackId="a" fill="#ef4444" radius={[0, 0, 4, 4]} />
        <Bar dataKey="variableTotal" name="Variable" stackId="a" fill="#3b82f6" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
