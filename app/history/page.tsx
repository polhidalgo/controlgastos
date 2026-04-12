import { getPastWeeks, getSettings } from "@/lib/actions";
import { format, parseISO } from "date-fns";
import WeeklyBarChart from "../components/WeeklyBarChart";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const [weeks, { weeklyBudget }] = await Promise.all([getPastWeeks(), getSettings()]);

  const chartData = weeks.slice(0, 8).reverse().map((week) => {
    const weekStart = parseISO(week.weekStart);
    const name = format(weekStart, "d MMM");
    return {
      name,
      total: parseFloat(week.total),
      budget: weeklyBudget,
    };
  });

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-white">Historial</h1>
        <p className="text-sm text-zinc-600 mt-0.5">Semanas anteriores</p>
      </div>

      {/* Bar chart overview */}
      {chartData.length > 0 && (
        <div
          className="rounded-3xl p-4 border animate-slide-up"
          style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}
        >
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-3">Gasto semanal</p>
          <WeeklyBarChart data={chartData} />
        </div>
      )}

      {weeks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center animate-scale-in">
          <div
            className="w-20 h-20 rounded-3xl flex items-center justify-center mb-4 text-4xl border"
            style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}
          >
            📅
          </div>
          <p className="text-zinc-400 font-semibold mb-1">Sin historial aun</p>
          <p className="text-zinc-600 text-sm">Las semanas pasadas apareceran aqui</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {weeks.map((week, i) => {
            const total = parseFloat(week.total);
            const over = total > weeklyBudget;
            const pct = weeklyBudget > 0 ? Math.min((total / weeklyBudget) * 100, 100) : 0;

            const weekStart = parseISO(week.weekStart);
            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekEnd.getDate() + 6);
            const label = `${format(weekStart, "d MMM")} - ${format(weekEnd, "d MMM yyyy")}`;

            const barColor = over ? "#ef4444" : pct > 80 ? "#f59e0b" : "#3b82f6";

            return (
              <li
                key={week.weekStart}
                className="rounded-2xl p-4 border animate-slide-up"
                style={{ background: "#1a1a1a", borderColor: "#2a2a2a", animationDelay: `${i * 0.05}s` }}
              >
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <p className="text-xs text-zinc-600 font-medium mb-0.5">{label}</p>
                    <p className="text-2xl font-bold" style={{ color: over ? "#f87171" : "#f5f5f5" }}>
                      ${total.toFixed(2)}
                    </p>
                  </div>
                  <div
                    className="px-2.5 py-1 rounded-xl border text-xs font-semibold"
                    style={
                      over
                        ? { background: "rgba(239,68,68,0.1)", color: "#f87171", borderColor: "rgba(239,68,68,0.25)" }
                        : { background: "rgba(34,197,94,0.1)", color: "#4ade80", borderColor: "rgba(34,197,94,0.25)" }
                    }
                  >
                    {over ? "Excedido" : "En presupuesto"}
                  </div>
                </div>

                <div className="w-full rounded-full h-[3px] mb-2" style={{ background: "#2a2a2a" }}>
                  <div
                    className="h-[3px] rounded-full transition-all"
                    style={{ width: `${pct}%`, background: barColor }}
                  />
                </div>

                <div className="flex justify-between text-xs text-zinc-600">
                  <span>{Number(week.count)} gastos · ${weeklyBudget.toFixed(2)} presupuesto</span>
                  <span style={{ color: over ? "#f87171" : "#4ade80" }}>
                    {over
                      ? `+$${(total - weeklyBudget).toFixed(2)} sobre`
                      : `$${(weeklyBudget - total).toFixed(2)} restante`}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
