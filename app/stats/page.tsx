import { getMonthlySummaries } from "@/lib/actions";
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

  if (summaries.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center px-4">
        <div
          className="w-20 h-20 rounded-3xl flex items-center justify-center mb-4 text-4xl border"
          style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}
        >
          📊
        </div>
        <p className="text-zinc-400 font-semibold mb-1">No statistics yet</p>
        <p className="text-zinc-600 text-sm">Add expenses to see your statistics</p>
      </div>
    );
  }

  const latest = summaries[summaries.length - 1];
  const prev = summaries.length >= 2 ? summaries[summaries.length - 2] : null;

  const budgetPct = latest.monthlyBudget > 0
    ? Math.min((latest.totalSpent / latest.monthlyBudget) * 100, 999)
    : 0;

  const trendPct = prev && prev.totalSpent > 0
    ? ((latest.totalSpent - prev.totalSpent) / prev.totalSpent) * 100
    : null;

  const firstMonth = summaries[0].month;
  const subtitle = summaries.length > 1 ? `Since ${firstMonth}` : latest.month;

  const comparisonData = summaries.map((m) => ({
    month: m.month.split(" ")[0],
    variableTotal: parseFloat(m.variableTotal.toFixed(2)),
    fixedTotal: parseFloat(m.fixedTotal.toFixed(2)),
    monthlyBudget: parseFloat(m.monthlyBudget.toFixed(2)),
  }));

  const latestDonutData =
    latest.byCategory
      .filter((c) => c.total > 0)
      .map((c) => ({ name: c.category, value: c.total, color: getColor(c.category) }));

  return (
    <div className="flex flex-col gap-5 pb-28 md:pb-10 px-4 max-w-2xl mx-auto pt-6">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold" style={{ color: "#f5f5f5" }}>Statistics</h1>
        <p className="text-xs text-zinc-600 mt-0.5">{subtitle}</p>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Total spending this month */}
        <div className="col-span-2 rounded-2xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">
            Total spending — {latest.month}
          </p>
          <p className="text-3xl font-bold tracking-tight" style={{ color: "#f5f5f5" }}>
            ${latest.totalSpent.toFixed(2)}
          </p>
          <div className="flex items-center gap-2 mt-1">
            <p className="text-xs text-zinc-600">
              {budgetPct.toFixed(0)}% of budget (${latest.monthlyBudget.toFixed(0)}/mo)
            </p>
            {trendPct !== null && (
              <span
                className="text-xs font-semibold"
                style={{ color: trendPct > 0 ? "#f87171" : "#4ade80" }}
              >
                {trendPct > 0 ? "▲" : "▼"} {Math.abs(trendPct).toFixed(0)}% vs last month
              </span>
            )}
          </div>
          {/* Budget progress bar */}
          <div className="w-full rounded-full h-[3px] mt-2" style={{ background: "#2a2a2a" }}>
            <div
              className="h-[3px] rounded-full transition-all"
              style={{
                width: `${Math.min(budgetPct, 100)}%`,
                background: budgetPct > 100 ? "#ef4444" : budgetPct > 80 ? "#f59e0b" : "#3b82f6",
              }}
            />
          </div>
        </div>

        {/* Variable */}
        <div className="rounded-2xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">Variable</p>
          <p className="text-xl font-bold" style={{ color: "#f5f5f5" }}>${latest.variableTotal.toFixed(2)}</p>
          <p className="text-xs text-zinc-600 mt-0.5">Monthly expenses</p>
        </div>

        {/* Fixed */}
        <div className="rounded-2xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">Fixed</p>
          <p className="text-xl font-bold" style={{ color: "#f5f5f5" }}>${latest.fixedTotal.toFixed(2)}</p>
          <p className="text-xs text-zinc-600 mt-0.5">Recurring expenses</p>
        </div>

        {/* Savings / Over budget */}
        <div className="col-span-2 rounded-2xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">
            {latest.savings >= 0 ? "Savings this month" : "Over budget this month"}
          </p>
          <p
            className="text-2xl font-bold tracking-tight"
            style={{ color: latest.savings >= 0 ? "#22c55e" : "#f87171" }}
          >
            {latest.savings >= 0 ? "+" : ""}${latest.savings.toFixed(2)}
          </p>
          <p className="text-xs text-zinc-600 mt-1">
            Budget ${latest.monthlyBudget.toFixed(0)} − fixed ${latest.fixedTotal.toFixed(0)} − variable ${latest.variableTotal.toFixed(0)}
          </p>
        </div>
      </div>

      {/* Monthly Comparison Bar Chart */}
      <div className="rounded-3xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
        <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-3">Monthly spending vs budget</p>
        <MonthlyComparisonChart data={comparisonData} />
      </div>

      {/* Latest month donut */}
      {latestDonutData.length > 0 && (
        <div className="rounded-3xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">
            By category — {latest.month}
          </p>
          <DonutChart data={latestDonutData} />
        </div>
      )}

      {/* Per-month breakdown table */}
      <div className="rounded-3xl p-4 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
        <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-3">Monthly summary</p>
        <div className="flex flex-col gap-2">
          {[...summaries].reverse().map((m) => {
            const diff = m.savings;
            return (
              <div
                key={m.monthKey}
                className="flex items-center justify-between py-2 border-b last:border-0"
                style={{ borderColor: "#2a2a2a" }}
              >
                <span className="text-sm text-zinc-300">{m.month}</span>
                <div className="flex gap-4 text-xs text-right">
                  <div>
                    <span className="text-zinc-600">Total </span>
                    <span className="text-white font-semibold">${m.totalSpent.toFixed(0)}</span>
                  </div>
                  <div>
                    <span className="text-zinc-600">Budget </span>
                    <span className="text-white font-semibold">${m.monthlyBudget.toFixed(0)}</span>
                  </div>
                  <div>
                    <span className="text-zinc-600">Diff. </span>
                    <span className="font-semibold" style={{ color: diff >= 0 ? "#22c55e" : "#f87171" }}>
                      {diff >= 0 ? "+" : ""}${diff.toFixed(0)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
