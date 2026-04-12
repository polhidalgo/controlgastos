import { getSettings, getRecurringExpenses } from "@/lib/actions";
import SettingsClient from "./SettingsClient";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [{ weeklyBudget }, recurring] = await Promise.all([
    getSettings(),
    getRecurringExpenses(),
  ]);

  return (
    <div className="space-y-5 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-white">Ajustes</h1>
        <p className="text-sm text-zinc-600 mt-0.5">Presupuesto y gastos fijos</p>
      </div>

      <div
        className="rounded-2xl border p-5 animate-slide-up"
        style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}
      >
        <SettingsClient currentBudget={weeklyBudget} recurringExpenses={recurring} />
      </div>

      <div className="space-y-2 animate-slide-up stagger-2">
        {[
          { icon: "📅", text: "El presupuesto aplica de Lunes a Domingo" },
          { icon: "🔄", text: "Cada semana se resetea automaticamente" },
          { icon: "🤖", text: "Las imagenes se analizan con IA y no se almacenan" },
        ].map((item) => (
          <div
            key={item.icon}
            className="flex items-center gap-3 rounded-2xl px-4 py-3 border"
            style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}
          >
            <span className="text-lg">{item.icon}</span>
            <p className="text-xs text-zinc-600">{item.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
