"use client";

import { useState, useTransition } from "react";
import { updateBudget, createRecurringExpense, deleteRecurringExpense } from "@/lib/actions";
import { useRouter } from "next/navigation";
import { CATEGORIES } from "@/lib/weeks";

type Recurring = {
  id: string;
  name: string;
  amount: string;
  frequency: "biweekly" | "monthly";
  category: string;
};

interface Props {
  currentBudget: number;
  recurringExpenses: Recurring[];
}

const INPUT_STYLE = {
  background: "#111111",
  border: "1px solid #2a2a2a",
  color: "#f5f5f5",
  borderRadius: "12px",
  outline: "none",
};

const FREQ_LABELS: Record<string, string> = {
  biweekly: "Quincenal",
  monthly: "Mensual",
};

const FREQ_WEEKLY: Record<string, (a: number) => number> = {
  biweekly: (a) => a / 2,
  monthly: (a) => (a * 12) / 52,
};

export default function SettingsClient({ currentBudget, recurringExpenses }: Props) {
  const router = useRouter();

  // Budget form
  const [budget, setBudget] = useState(String(currentBudget));
  const [saved, setSaved] = useState(false);
  const [budgetError, setBudgetError] = useState("");
  const [isBudgetPending, startBudgetTransition] = useTransition();

  // Recurring form
  const [recName, setRecName] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recFreq, setRecFreq] = useState<"biweekly" | "monthly">("monthly");
  const [recCategory, setRecCategory] = useState("Utilities");
  const [recError, setRecError] = useState("");
  const [isRecPending, startRecTransition] = useTransition();
  const [isDeleting, startDeleteTransition] = useTransition();

  async function handleBudgetSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = parseFloat(budget);
    if (isNaN(value) || value <= 0) { setBudgetError("Introduce un presupuesto valido"); return; }
    setBudgetError("");
    startBudgetTransition(async () => {
      await updateBudget(value);
      setSaved(true);
      setTimeout(() => { setSaved(false); router.push("/"); }, 1500);
    });
  }

  async function handleAddRecurring(e: React.FormEvent) {
    e.preventDefault();
    const amount = parseFloat(recAmount);
    if (!recName || isNaN(amount) || amount <= 0) { setRecError("Nombre e importe son obligatorios"); return; }
    setRecError("");
    startRecTransition(async () => {
      await createRecurringExpense({ name: recName, amount, frequency: recFreq, category: recCategory });
      setRecName(""); setRecAmount(""); setRecFreq("monthly"); setRecCategory("Utilities");
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">

      {/* ── Budget ─────────────────────────────────────────────────────── */}
      <section>
        <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-4">Presupuesto semanal</p>
        <form onSubmit={handleBudgetSubmit} className="space-y-4">
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-lg text-zinc-600">$</span>
            <input
              type="number"
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
              step="0.01" min="0"
              className="w-full text-2xl font-bold pl-9 pr-4 py-3.5 focus:ring-2 focus:ring-blue-500"
              style={INPUT_STYLE}
              required
            />
          </div>

          {budgetError && (
            <div className="rounded-xl px-4 py-3 flex items-center gap-2 border" style={{ background: "rgba(239,68,68,0.08)", borderColor: "rgba(239,68,68,0.2)" }}>
              <span>⚠️</span><p className="text-sm" style={{ color: "#f87171" }}>{budgetError}</p>
            </div>
          )}
          {saved && (
            <div className="rounded-xl px-4 py-3 flex items-center gap-2 border" style={{ background: "rgba(34,197,94,0.08)", borderColor: "rgba(34,197,94,0.2)" }}>
              <span>✓</span><p className="text-sm font-semibold" style={{ color: "#4ade80" }}>Guardado</p>
            </div>
          )}

          <button
            type="submit" disabled={isBudgetPending}
            className="w-full text-white font-bold py-3.5 rounded-2xl transition-all disabled:opacity-30 text-base"
            style={{ background: isBudgetPending ? "#1a1a1a" : "#3b82f6", boxShadow: isBudgetPending ? "none" : "0 4px 24px rgba(59,130,246,0.3)" }}
          >
            {isBudgetPending ? "Guardando..." : "Guardar presupuesto"}
          </button>
        </form>
      </section>

      {/* ── Recurring Expenses ─────────────────────────────────────────── */}
      <section>
        <p className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-4">Gastos Fijos</p>

        {/* Existing list */}
        {recurringExpenses.length > 0 && (
          <ul className="space-y-2 mb-5">
            {recurringExpenses.map((r) => {
              const amount = parseFloat(r.amount);
              const weekly = FREQ_WEEKLY[r.frequency](amount);
              return (
                <li
                  key={r.id}
                  className="flex items-center gap-3 px-4 py-3 rounded-2xl border"
                  style={{ background: "#111111", borderColor: "#2a2a2a" }}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-white truncate">{r.name}</p>
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                        style={{ background: "rgba(59,130,246,0.1)", color: "#60a5fa", borderColor: "rgba(59,130,246,0.2)" }}
                      >
                        {FREQ_LABELS[r.frequency]}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 mt-0.5">
                      ${amount.toFixed(2)} · ~${weekly.toFixed(2)}/semana · {r.category}
                    </p>
                  </div>
                  <form action={async () => {
                    "use server";
                  }}>
                    <button
                      type="button"
                      onClick={() => startDeleteTransition(async () => { await deleteRecurringExpense(r.id); router.refresh(); })}
                      disabled={isDeleting}
                      className="w-8 h-8 flex items-center justify-center rounded-full text-zinc-700 hover:text-red-400 hover:bg-red-500/10 transition-all"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                        <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                      </svg>
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}

        {/* Add form */}
        <form onSubmit={handleAddRecurring} className="space-y-3 pt-3 border-t" style={{ borderColor: "#2a2a2a" }}>
          <p className="text-xs font-semibold text-zinc-600">Anadir gasto fijo</p>

          <input
            type="text"
            value={recName}
            onChange={(e) => setRecName(e.target.value)}
            placeholder="Nombre (ej: Renta)"
            className="w-full text-sm px-4 py-3 focus:ring-2 focus:ring-blue-500"
            style={INPUT_STYLE}
          />

          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600 font-bold">$</span>
              <input
                type="number"
                value={recAmount}
                onChange={(e) => setRecAmount(e.target.value)}
                placeholder="0.00"
                step="0.01" min="0"
                className="w-full text-base font-bold pl-7 pr-3 py-3 focus:ring-2 focus:ring-blue-500"
                style={INPUT_STYLE}
              />
            </div>
            <select
              value={recFreq}
              onChange={(e) => setRecFreq(e.target.value as "biweekly" | "monthly")}
              className="flex-1 text-sm px-3 py-3 focus:ring-2 focus:ring-blue-500"
              style={INPUT_STYLE}
            >
              <option value="biweekly">Quincenal</option>
              <option value="monthly">Mensual</option>
            </select>
          </div>

          <select
            value={recCategory}
            onChange={(e) => setRecCategory(e.target.value)}
            className="w-full text-sm px-4 py-3 focus:ring-2 focus:ring-blue-500"
            style={INPUT_STYLE}
          >
            {CATEGORIES.map((c) => (
              <option key={c.label} value={c.label}>{c.icon} {c.label}</option>
            ))}
          </select>

          {recError && (
            <div className="rounded-xl px-4 py-3 flex items-center gap-2 border" style={{ background: "rgba(239,68,68,0.08)", borderColor: "rgba(239,68,68,0.2)" }}>
              <span>⚠️</span><p className="text-sm" style={{ color: "#f87171" }}>{recError}</p>
            </div>
          )}

          <button
            type="submit" disabled={isRecPending}
            className="w-full text-white font-bold py-3 rounded-2xl transition-all disabled:opacity-30 text-sm"
            style={{ background: "#1a1a1a", border: "1px solid #2a2a2a" }}
          >
            {isRecPending ? "Guardando..." : "+ Anadir gasto fijo"}
          </button>
        </form>
      </section>
    </div>
  );
}
