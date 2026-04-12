"use client";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, ReferenceLine } from "recharts";

interface WeeklyBarChartProps {
  data: { name: string; total: number; budget: number }[];
}

export default function WeeklyBarChart({ data }: WeeklyBarChartProps) {
  if (data.length === 0) return null;

  const maxBudget = data[0]?.budget ?? 0;

  return (
    <div style={{ width: "100%", height: 180 }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 4, right: 4, left: -28, bottom: 4 }}>
          <XAxis
            dataKey="name"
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
          <Tooltip
            formatter={(val) => [`$${Number(val).toFixed(2)}`]}
            contentStyle={{
              background: "#1a1a1a",
              border: "1px solid #2a2a2a",
              borderRadius: "12px",
              color: "#f5f5f5",
              fontSize: "12px",
              padding: "8px 12px",
            }}
            itemStyle={{ color: "#f5f5f5" }}
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
          />
          {maxBudget > 0 && (
            <ReferenceLine
              y={maxBudget}
              stroke="#2a2a2a"
              strokeDasharray="4 4"
              label={{ value: "Budget", fill: "#71717a", fontSize: 9, position: "insideTopRight" }}
            />
          )}
          <Bar dataKey="total" radius={[5, 5, 0, 0]} maxBarSize={36}>
            {data.map((entry, index) => (
              <Cell
                key={index}
                fill={entry.total > entry.budget ? "#ef4444" : "#3b82f6"}
                fillOpacity={0.85}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
