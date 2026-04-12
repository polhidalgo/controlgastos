"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { createExpense } from "@/lib/actions";
import { CATEGORIES, getCategoryMeta } from "@/lib/weeks";

type Tab = "manual" | "photo" | "screenshot";
type AnalysisResult = { category: string; price: number; date: string };

const todayStr = () => new Date().toISOString().split("T")[0];

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "manual",     label: "Manual",     icon: "✏️" },
  { id: "photo",      label: "Foto",       icon: "📷" },
  { id: "screenshot", label: "Screenshot", icon: "📱" },
];

const INPUT_STYLE = {
  background: "#111111",
  border: "1px solid #2a2a2a",
  color: "#f5f5f5",
  borderRadius: "12px",
  outline: "none",
};

export default function AddPage() {
  const router = useRouter();
  const [tab, setTab]             = useState<Tab>("manual");
  const [saving, setSaving]       = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError]         = useState("");
  const [analyzed, setAnalyzed]   = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [category, setCategory]     = useState("");
  const [price, setPrice]           = useState("");
  const [date, setDate]             = useState(todayStr());
  const [description, setDescription] = useState("");

  async function analyzeImage(file: File) {
    setAnalyzing(true);
    setError("");
    setAnalyzed(false);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await fetch("/api/analyze", { method: "POST", body: fd });
      if (!res.ok) throw new Error("Error al analizar la imagen");
      const data: AnalysisResult = await res.json();
      setCategory(data.category);
      setPrice(String(data.price));
      setDate(data.date);
      setAnalyzed(true);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Error inesperado");
    } finally {
      setAnalyzing(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) analyzeImage(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!category || !price || !date) {
      setError("Categoria, precio y fecha son obligatorios");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await createExpense({
        category,
        price: parseFloat(price),
        date,
        description: description || undefined,
        entryType: tab,
      });
      router.push("/");
    } catch {
      setError("Error al guardar el gasto");
      setSaving(false);
    }
  }

  function resetForm() {
    setCategory("");
    setPrice("");
    setDate(todayStr());
    setDescription("");
    setError("");
    setAnalyzed(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  const showForm = tab === "manual" || analyzed;

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-white">Nuevo gasto</h1>
        <p className="text-sm text-zinc-600 mt-0.5">Elige como quieres registrarlo</p>
      </div>

      {/* Tab selector */}
      <div className="p-1 rounded-2xl flex gap-1 border" style={{ background: "#1a1a1a", borderColor: "#2a2a2a" }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => { setTab(t.id); resetForm(); }}
            className="flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold transition-all"
            style={
              tab === t.id
                ? { background: "#111111", color: "#60a5fa", boxShadow: "0 1px 6px rgba(0,0,0,0.4)" }
                : { color: "#52525b" }
            }
          >
            <span className="text-base">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>

      {/* Image upload area */}
      {(tab === "photo" || tab === "screenshot") && !analyzed && (
        <div
          onClick={() => !analyzing && fileRef.current?.click()}
          className="relative rounded-2xl p-8 text-center transition-all cursor-pointer border-2 border-dashed"
          style={{
            background: analyzing ? "rgba(59,130,246,0.05)" : "#1a1a1a",
            borderColor: analyzing ? "#3b82f6" : "#2a2a2a",
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture={tab === "photo" ? "environment" : undefined}
            className="hidden"
            onChange={handleFileChange}
          />

          {analyzing ? (
            <div className="space-y-3">
              <div className="flex items-center justify-center">
                <div className="w-12 h-12 border-4 border-blue-900 border-t-blue-500 rounded-full animate-spin" />
              </div>
              <div>
                <p className="font-semibold text-blue-400">Analizando imagen...</p>
                <p className="text-sm text-zinc-600 mt-0.5">La IA esta extrayendo los datos</p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                className="w-16 h-16 mx-auto rounded-2xl flex items-center justify-center text-3xl border"
                style={{ background: "#111111", borderColor: "#2a2a2a" }}
              >
                {tab === "photo" ? "📷" : "📱"}
              </div>
              <div>
                <p className="font-semibold text-zinc-300">
                  {tab === "photo" ? "Fotografía el recibo" : "Sube el screenshot"}
                </p>
                <p className="text-sm text-zinc-600 mt-0.5">
                  {tab === "photo" ? "Toca para abrir la camara" : "Toca para seleccionar una imagen"}
                </p>
              </div>
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border"
                style={{ background: "rgba(59,130,246,0.1)", color: "#60a5fa", borderColor: "rgba(59,130,246,0.2)" }}
              >
                IA extrae categoria, precio y fecha
              </div>
            </div>
          )}
        </div>
      )}

      {/* Analyzed success banner */}
      {analyzed && (
        <div className="rounded-2xl px-4 py-3 flex items-center gap-3 animate-scale-in border" style={{ background: "rgba(34,197,94,0.08)", borderColor: "rgba(34,197,94,0.2)" }}>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center text-lg flex-shrink-0" style={{ background: "rgba(34,197,94,0.15)" }}>✓</div>
          <div className="flex-1">
            <p className="text-sm font-semibold" style={{ color: "#4ade80" }}>Imagen analizada correctamente</p>
            <p className="text-xs text-zinc-500">Revisa y ajusta los datos si es necesario</p>
          </div>
          <button onClick={resetForm} className="text-xs font-medium text-zinc-500 hover:text-zinc-300">
            Nueva
          </button>
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div className="rounded-2xl px-4 py-3 flex items-center gap-3 animate-scale-in border" style={{ background: "rgba(239,68,68,0.08)", borderColor: "rgba(239,68,68,0.2)" }}>
          <div className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: "rgba(239,68,68,0.15)" }}>⚠️</div>
          <p className="text-sm flex-1" style={{ color: "#f87171" }}>{error}</p>
        </div>
      )}

      {/* Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="space-y-4 animate-slide-up">

          {/* Category grid */}
          <div>
            <label className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest block mb-2">Categoria</label>
            <div className="grid grid-cols-3 gap-2">
              {CATEGORIES.map((cat) => {
                const isSelected = category === cat.label;
                return (
                  <button
                    key={cat.label}
                    type="button"
                    onClick={() => setCategory(cat.label)}
                    className="flex flex-col items-center gap-1 py-3 px-2 rounded-2xl text-xs font-semibold transition-all active:scale-95 border"
                    style={
                      isSelected
                        ? {
                            borderColor: "rgba(59,130,246,0.4)",
                            background: "rgba(59,130,246,0.12)",
                            color: "#60a5fa",
                          }
                        : {
                            borderColor: "#2a2a2a",
                            background: "#1a1a1a",
                            color: "#52525b",
                          }
                    }
                  >
                    <span className="text-xl">{cat.icon}</span>
                    <span className="truncate w-full text-center">{cat.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-2">
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="O escribe una categoria..."
                className="w-full text-sm px-3 py-2.5 focus:ring-2 focus:ring-blue-500"
                style={INPUT_STYLE}
              />
            </div>
          </div>

          {/* Price */}
          <div>
            <label className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest block mb-2">Precio (AUD)</label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-lg text-zinc-600">$</span>
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
                step="0.01"
                min="0"
                className="w-full text-2xl font-bold pl-9 pr-4 py-3.5 focus:ring-2 focus:ring-blue-500"
                style={INPUT_STYLE}
                required
              />
            </div>
          </div>

          {/* Date */}
          <div>
            <label className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest block mb-2">Fecha</label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full text-sm px-4 py-3 focus:ring-2 focus:ring-blue-500"
              style={INPUT_STYLE}
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="text-[10px] font-bold text-zinc-600 uppercase tracking-widest block mb-2">
              Nota <span className="font-normal normal-case text-zinc-700">(opcional)</span>
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej: Compra semanal en Woolworths..."
              className="w-full text-sm px-4 py-3 focus:ring-2 focus:ring-blue-500"
              style={INPUT_STYLE}
            />
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={saving || !category || !price}
            className="w-full text-white font-bold py-4 rounded-2xl transition-all active:scale-98 disabled:opacity-30 disabled:cursor-not-allowed text-base"
            style={{
              background: saving || !category || !price ? "#1a1a1a" : "#3b82f6",
              boxShadow: saving || !category || !price ? "none" : "0 4px 24px rgba(59,130,246,0.3)",
            }}
          >
            {saving ? (
              <span className="flex items-center justify-center gap-2">
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Guardando...
              </span>
            ) : (
              "Guardar gasto"
            )}
          </button>
        </form>
      )}
    </div>
  );
}
