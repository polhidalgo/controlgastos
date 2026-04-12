import { getExpensesByWeek, getWeeklyTotal, getSettings, deleteExpense, getAmortizedWeeklyCost } from "@/lib/actions";
import { currentWeekStart } from "@/lib/weeks";
import { getCategoryMeta } from "@/lib/weeks";
import { format, parseISO, differenceInCalendarDays } from "date-fns";
import Link from "next/link";
import DonutChart from "./components/DonutChart";
import StatCard from "./components/StatCard";

export const dynamic = "force-dynamic";

const CATEGORY_COLORS: Record<string, string> = {
  Groceries: "#22c55e",
  Restaurant: "#f97316",
  Transport: "#3b82f6",
  Coffee: "#f59e0b",
  Entertainment: "#a855f7",
  Health: "#ef4444",
  Shopping: "#ec4899",
  Utilities: "#14b8a6",
  Other: "#71717a",
};

const ENTRY_ICON: Record<string, string> = {
  photo: "📷",
  screenshot: "📱",
  manual: "✏️",
};

async function DeleteButton({ id }: { id: string }) {
  async function action() {
    "use server";
    await deleteExpense(id);
  }
  return (
    <form action={action}>
      <button
        type="submit"
        className="w-8 h-8 flex items-center justify-center rounded-full text-zinc-700 hover:text-red-400 hover:bg-red-500/10 transition-all"
        title="Eliminar"
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <line x1="18" y1="6" x2="6" y2="18"/>
          <line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </form>
  );
}

export default async function DashboardPage() {
  const weekStart = currentWeekStart();
  const [expenseList, total, { weeklyBudget }, amortizedWeekly] = await Promise.all([
    getExpensesByWeek(weekStart),
    getWeeklyTotal(weekStart),
    getSettings(),
    getAmortizedWeeklyCost(),
  ]);

  const percentage = weeklyBudget > 0 ? Math.min((total / weeklyBudget) * 100, 100) : 0;
  const overBudget = total > weeklyBudget;
  const remaining = weeklyBudget - total;

  const weekStartDate = parseISO(weekStart);
  const weekEndDate = new Date(weekStartDate);
  weekEndDate.setDate(weekEndDate.getDate() + 6);
  const weekLabel = `${format(weekStartDate, "d MMM")} - ${format(weekEndDate, "d MMM")}`;

  const daysElapsed = Math.max(1, differenceInCalendarDays(new Date(), weekStartDate) + 1);
  const dailyAvg = total / daysElapsed;

  const catTotals: Record<string, number> = {};
  for (const exp of expenseList) {
    const val = typeof exp.price === "string" ? parseFloat(exp.price) : Number(exp.price);
    catTotals[exp.category] = (catTotals[exp.category] || 0) + val;
  }
  const donutData = Object.entries(catTotals)
    .map(([name, value]) => ({ name, value, color: CATEGORY_COLORS[name] ?? "#71717a" }))
    .sort((a, b) => b.value - a.value);

  const barColor = overBudget ? "#ef4444" : percentage > 80 ? "#f59e0b" : "#3b82f6";

  return (
    <div className="space-y-4 animate-fade-in">

      {/* Hero Budget Card */}
      <div
        className="relative rounded-3xl p-5 overflow-hidden border"
        style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}
      >
        <div className="relative">
          <div className="flex items-start justify-between mb-5">
            <div>
              <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-0.5">Semana actual</p>
              <p className="text-sm text-zinc-500">{weekLabel}</p>
            </div>
            {overBudget ? (
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full border" style={{ background: "rgba(239,68,68,0.1)", color: "#f87171", borderColor: "rgba(239,68,68,0.25)" }}>
                Excedido
              </span>
            ) : (
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full border" style={{ background: "rgba(59,130,246,0.1)", color: "#60a5fa", borderColor: "rgba(59,130,246,0.25)" }}>
                {Math.round(percentage)}% usado
              </span>
            )}
          </div>

          <div className="flex items-end justify-between mb-5">
            <div>
              <p className="text-zinc-600 text-xs mb-1">Gastado</p>
              <p className="font-bold tracking-tight leading-none" style={{ fontSize: "2.8rem", color: overBudget ? "#f87171" : "#f5f5f5" }}>
                ${total.toFixed(2)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-zinc-600 text-xs mb-1">Presupuesto</p>
              <p className="text-zinc-300 text-xl font-semibold">${weeklyBudget.toFixed(2)}</p>
            </div>
          </div>

          <div className="w-full rounded-full h-[3px] mb-2" style={{ background: "#2a2a2a" }}>
            <div
              className="h-[3px] rounded-full transition-all duration-700"
              style={{ width: `${percentage}%`, background: barColor }}
            />
          </div>

          <div className="flex justify-between text-xs text-zinc-600">
            {overBudget ? (
              <span style={{ color: "#f87171" }}>Sobrepasado en ${(total - weeklyBudget).toFixed(2)}</span>
            ) : (
              <span>Quedan <span className="text-white font-semibold">${remaining.toFixed(2)}</span></span>
            )}
            <span>{Math.round(percentage)}% de ${weeklyBudget.toFixed(2)}</span>
          </div>

          {amortizedWeekly > 0 && (
            <div className="mt-3 pt-3 border-t flex items-center justify-between" style={{ borderColor: "#2a2a2a" }}>
              <span className="text-xs text-zinc-600">Disponible real <span className="text-zinc-700">(incl. fijos)</span></span>
              <span className="text-sm font-bold" style={{ color: remaining - amortizedWeekly < 0 ? "#f87171" : "#4ade80" }}>
                ${(remaining - amortizedWeekly).toFixed(2)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Stat Cards */}
      <div className={`grid gap-2.5 animate-slide-up stagger-1 ${amortizedWeekly > 0 ? "grid-cols-2" : "grid-cols-3"}`}>
        <StatCard label="Gastado" value={`$${total.toFixed(0)}`} sub={`de $${weeklyBudget.toFixed(0)}`} />
        <StatCard label="Media/dia" value={`$${dailyAvg.toFixed(0)}`} sub={`${daysElapsed} dia${daysElapsed !== 1 ? "s" : ""}`} />
        {amortizedWeekly > 0 ? (
          <StatCard label="Fijos/sem" value={`$${amortizedWeekly.toFixed(0)}`} sub="amortizado" />
        ) : null}
        <StatCard label="Gastos" value={String(expenseList.length)} sub="esta semana" />
      </div>

      {/* Donut Chart */}
      {donutData.length > 0 && (
        <div
          className="rounded-3xl p-4 border animate-slide-up stagger-2"
          style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}
        >
          <p className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest mb-1">Por categoria</p>
          <DonutChart data={donutData} />
        </div>
      )}

      {/* Expense List */}
      <div className="animate-slide-up stagger-3">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest">Esta semana</h2>
          <span className="text-xs text-zinc-700">{expenseList.length} gasto{expenseList.length !== 1 ? "s" : ""}</span>
        </div>

        {expenseList.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center animate-scale-in">
            <div
              className="w-20 h-20 rounded-3xl flex items-center justify-center mb-4 text-4xl border"
              style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}
            >
              🧾
            </div>
            <p className="text-zinc-400 font-semibold mb-1">Sin gastos esta semana</p>
            <p className="text-zinc-600 text-sm mb-5">Empieza registrando tu primer gasto</p>
            <Link
              href="/add"
              className="bg-blue-500 hover:bg-blue-600 active:scale-95 text-white text-sm font-semibold px-5 py-2.5 rounded-xl transition-all"
            >
              Anadir gasto
            </Link>
          </div>
        ) : (
          <ul className="space-y-2">
            {expenseList.map((exp, i) => {
              const cat = getCategoryMeta(exp.category);
              const price = typeof exp.price === "string" ? parseFloat(exp.price) : Number(exp.price);
              return (
                <li
                  key={exp.id}
                  className="rounded-2xl px-4 py-3.5 flex items-center gap-3 border animate-slide-up"
                  style={{ background: "#1a1a1a", borderColor: "#2a2a2a", animationDelay: `${i * 0.04}s` }}
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0 ${cat.bg} ${cat.border} border`}>
                    {cat.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className={`text-xs font-semibold ${cat.text}`}>{exp.category}</span>
                      <span className="text-zinc-700 text-xs">·</span>
                      <span className="text-xs text-zinc-600">{ENTRY_ICON[exp.entryType]}</span>
                    </div>
                    <p className="text-xs text-zinc-600 truncate">
                      {exp.description || format(parseISO(exp.date), "EEE d MMM")}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className="font-bold text-white text-base">${price.toFixed(2)}</span>
                    <DeleteButton id={exp.id} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
