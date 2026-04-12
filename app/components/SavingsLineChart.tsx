"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from "recharts";

interface DataPoint {
  month: string;
  savings: number;
}

interface Props {
  data: DataPoint[];
}

function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) {
  if (active && payload && payload.length) {
    const val = payload[0].value;
    return (
      <div className="rounded-xl px-3 py-2 text-xs" style={{ background: "#1a1a1a", border: "1px solid #2a2a2a" }}>
        <p className="text-zinc-400 mb-0.5">{label}</p>
        <p className="font-bold" style={{ color: val >= 0 ? "#22c55e" : "#f87171" }}>
          {val >= 0 ? "+" : ""}${val.toFixed(2)}
        </p>
      </div>
    );
  }
  return null;
}

export default function SavingsLineChart({ data }: Props) {
  const hasData = data.some((d) => d.savings !== 0);

  if (!hasData) {
    return (
      <div className="flex items-center justify-center h-32 text-xs text-zinc-600">
        Sin datos suficientes
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={180}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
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
        />
        <Tooltip content={<CustomTooltip />} />
        <ReferenceLine y={0} stroke="#3f3f46" strokeDasharray="3 3" />
        <Line
          type="monotone"
          dataKey="savings"
          stroke="#22c55e"
          strokeWidth={2}
          dot={{ fill: "#22c55e", r: 3, strokeWidth: 0 }}
          activeDot={{ r: 5, fill: "#22c55e" }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
