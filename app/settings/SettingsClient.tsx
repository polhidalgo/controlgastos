"use client";

import { useState, useTransition } from "react";
import { updateBudget } from "@/lib/actions";
import { useRouter } from "next/navigation";

const INPUT_STYLE = {
  background: "#111111",
  border: "1px solid #2a2a2a",
  color: "#f5f5f5",
  borderRadius: "12px",
  outline: "none",
};

export default function SettingsClient({ currentBudget }: { currentBudget: number }) {
  const [budget, setBudget] = useState(String(currentBudget));
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = parseFloat(budget);
    if (isNaN(value) || value <= 0) {
      setError("Introduce un presupuesto valido");
      return;
    }
    setError("");
    startTransition(async () => {
      await updateBudget(value);
      setSaved(true);
      setTimeout(() => {
        setSaved(false);
        router.push("/");
      }, 1500);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest block mb-2">
          Presupuesto semanal (AUD)
        </label>
        <div className="relative">
          <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-lg text-zinc-600">$</span>
          <input
            type="number"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            step="0.01"
            min="0"
            className="w-full text-2xl font-bold pl-9 pr-4 py-3.5 focus:ring-2 focus:ring-blue-500"
            style={INPUT_STYLE}
            required
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl px-4 py-3 flex items-center gap-2 animate-scale-in border" style={{ background: "rgba(239,68,68,0.08)", borderColor: "rgba(239,68,68,0.2)" }}>
          <span>⚠️</span>
          <p className="text-sm" style={{ color: "#f87171" }}>{error}</p>
        </div>
      )}

      {saved && (
        <div className="rounded-xl px-4 py-3 flex items-center gap-2 animate-scale-in border" style={{ background: "rgba(34,197,94,0.08)", borderColor: "rgba(34,197,94,0.2)" }}>
          <span>✓</span>
          <p className="text-sm font-semibold" style={{ color: "#4ade80" }}>Presupuesto guardado</p>
        </div>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full text-white font-bold py-4 rounded-2xl transition-all active:scale-98 disabled:opacity-30 disabled:cursor-not-allowed text-base"
        style={{
          background: isPending ? "#1a1a1a" : "#3b82f6",
          boxShadow: isPending ? "none" : "0 4px 24px rgba(59,130,246,0.3)",
        }}
      >
        {isPending ? (
          <span className="flex items-center justify-center gap-2">
            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            Guardando...
          </span>
        ) : (
          "Guardar presupuesto"
        )}
      </button>
    </form>
  );
}
