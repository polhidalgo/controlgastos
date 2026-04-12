import { getMonthlySummaries } from "@/lib/actions";
import SavingsLineChart from "@/app/components/SavingsLineChart";
import MonthlyComparisonChart from "@/app/components/MonthlyComparisonChart";
import DonutChart from "@/app/components/DonutChart";

export const dynamic = "force-dynamic";

const CATEGORY_COLORS: Record<string, string> = {
  Alimentación: "#3b82f6",
  Transporte: "#f59e0b",
  Salud: "#22c55e",
  Entretenimiento: "#a855f7",
  Ropa: "#ec4899",
  Hogar: "#f97316",
  Utilities: "#ef4444",
  Otros: "#71717a",
};

function getColor(category: string) {
  return CATEGORY_COLORS[category] ?? "#71717a";
}

export default async function StatsPage() {
  const summaries = await getMonthlySummaries(6);

  const totalSavings = summaries.reduce((s, m) => s + m.savings, 0);
  const latest = summaries[summaries.length - 1];

  const savingsLineData = summaries.map((m) => ({
    month: m.month.split(" ")[0], // "Ene", "Feb", …
    savings: parseFloat(m.savings.toFixed(2)),
  }));

  const comparisonData = summaries.map((m) => ({
    month: m.month.split(" ")[0],
    variableTotal: parseFloat(m.variableTotal.toFixed(2)),
    fixedTotal: parseFloat(m.fixedTotal.toFixed(2)),
    monthlyBudget: parseFloat(m.monthlyBudget.toFixed(2)),
  }));

  const latestDonutData =
    latest?.byCategory
      .filter((c) => c.total > 0)
      .map((c) => ({ name: c.category, value: c.total, color: getColor(c.category) })) ?? [];

  return (
    <div className="flex flex-col gap-5 pb-28 md:pb-10 px-4 max-w-2xl mx-auto pt-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold" style={{ color: "#f5f5f5" }}>Estadísticas</h1>
        <p className="text-xs text-zinc-600 mt-0.5">Últimos 6 meses</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Total savings */}
        <div className="col-span-2 rounded-2xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">Ahorro total (6 meses)</p>
          <p className="text-3xl font-bold tracking-tight" style={{ color: totalSavings >= 0 ? "#22c55e" : "#f87171" }}>
            {totalSavings >= 0 ? "+" : ""}${totalSavings.toFixed(2)}
          </p>
          <p className="text-xs text-zinc-600 mt-1">
            Presupuesto − fijos − gastos variables
          </p>
        </div>

        {/* Last month variable */}
        <div className="rounded-2xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">Variable {latest?.month ?? ""}</p>
          <p className="text-xl font-bold" style={{ color: "#f5f5f5" }}>${(latest?.variableTotal ?? 0).toFixed(2)}</p>
        </div>

        {/* Last month fixed */}
        <div className="rounded-2xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">Fijos {latest?.month ?? ""}</p>
          <p className="text-xl font-bold" style={{ color: "#f5f5f5" }}>${(latest?.fixedTotal ?? 0).toFixed(2)}</p>
        </div>
      </div>

      {/* Savings Line Chart */}
      <div className="rounded-3xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
        <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-3">Ahorro mensual</p>
        <SavingsLineChart data={savingsLineData} />
      </div>

      {/* Monthly Comparison Bar Chart */}
      <div className="rounded-3xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
        <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-3">Gasto vs presupuesto</p>
        <MonthlyComparisonChart data={comparisonData} />
      </div>

      {/* Latest month donut */}
      {latestDonutData.length > 0 && (
        <div className="rounded-3xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">
            Por categoría — {latest?.month}
          </p>
          <DonutChart data={latestDonutData} />
        </div>
      )}

      {/* Per-month breakdown table */}
      <div className="rounded-3xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
        <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-3">Resumen mensual</p>
        <div className="flex flex-col gap-2">
          {[...summaries].reverse().map((m) => (
            <div
              key={m.monthKey}
              className="flex items-center justify-between py-2 border-b last:border-0"
              style={{ borderColor: "#2a2a2a" }}
            >
              <span className="text-sm text-zinc-300">{m.month}</span>
              <div className="flex gap-4 text-xs text-right">
                <div>
                  <span className="text-zinc-600">Variable </span>
                  <span className="text-white font-semibold">${m.variableTotal.toFixed(0)}</span>
                </div>
                <div>
                  <span className="text-zinc-600">Ahorro </span>
                  <span className="font-semibold" style={{ color: m.savings >= 0 ? "#22c55e" : "#f87171" }}>
                    {m.savings >= 0 ? "+" : ""}${m.savings.toFixed(0)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
