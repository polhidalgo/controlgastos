"use client";

import { useActionState, useState } from "react";
import { importWorkoutAction } from "@/lib/actions";
import { MAT_TYPES } from "@/lib/program-model";
import { TARGETS, type TargetKey } from "./targets";


const CONDITIONING_OPTIONS = [
  { value: "main", label: "Main" },
  { value: "alternative", label: "Alternative" },
] as const;

export default function ImportForm({ programId, initialTarget = "mat" }: { programId:string; initialTarget?: TargetKey }) {
  const [state, action, pending] = useActionState(importWorkoutAction, undefined);
  const [target, setTarget] = useState<TargetKey>(initialTarget);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rpe, setRpe] = useState<number | null>(null);

  return (
    <form action={action} className="card p-5 space-y-5">
      <input type="hidden" name="programId" value={programId} />
      <label className="block cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition-colors hover:bg-[var(--surface-2)]" style={{ borderColor: fileName ? "var(--ink)" : "#cfc9ba" }}>
        <input type="file" name="file" accept=".fit,application/octet-stream" className="sr-only" required onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)} />
        <span className="block text-3xl">⌚</span>
        <span className="block font-bold mt-1">{fileName ?? "Choose the .fit file"}</span>
        <span className="block text-xs mt-0.5" style={{ color: "var(--muted)" }}>Zepp → workout → Export → FIT</span>
      </label>

      <fieldset className="space-y-2">
        <legend className="label mb-2">Save as</legend>
        <input type="hidden" name="target" value={target} />
        <div className="flex flex-wrap gap-2">
          {TARGETS.map((t) => (
            <button key={t.key} type="button" className="pill" data-active={target === t.key} onClick={() => setTarget(t.key)}>
              {t.label}
            </button>
          ))}
        </div>
      </fieldset>

      {target === "conditioning-main" && (
        <fieldset className="space-y-2">
          <legend className="label mb-2">Protocol (from that week's plan)</legend>
          <div className="flex flex-wrap gap-2">
            {CONDITIONING_OPTIONS.map((o) => (
              <label key={o.value} className="cursor-pointer">
                <input type="radio" name="type" value={o.value} defaultChecked={o.value === "main"} className="peer sr-only" />
                <span className="pill peer-checked:bg-[var(--ink)] peer-checked:text-white">{o.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {target === "mat" && (
        <fieldset className="space-y-2">
          <legend className="label mb-2">Type</legend>
          <div className="flex flex-wrap gap-2">
            {MAT_TYPES.map((t) => (
              <label key={t} className="cursor-pointer">
                <input type="radio" name="type" value={t} defaultChecked={t === "No-Gi"} className="peer sr-only" />
                <span className="pill peer-checked:bg-[var(--ink)] peer-checked:text-white">{t}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <div className="space-y-2">
        <span className="label">RPE (optional — you can rate it later)</span>
        <input type="hidden" name="rpe" value={rpe ?? ""} />
        <div className="grid grid-cols-5 gap-1.5">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setRpe(rpe === v ? null : v)}
              className="h-11 rounded-full text-sm font-extrabold border-2 transition-all active:scale-90"
              style={rpe === v ? { background: "var(--yellow)", borderColor: "var(--ink)" } : { borderColor: "var(--border)" }}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <label className="block space-y-1">
        <span className="label">Notes</span>
        <textarea name="notes" className="input" rows={2} placeholder="Rounds, partners, injuries…" />
      </label>

      {state?.error && <p className="text-sm font-bold" style={{ color: "var(--red)" }}>⚠ {state.error} <a className="underline" href="/progress">Review sessions</a></p>}

      <button className="btn btn-yellow w-full text-lg" disabled={pending}>
        {pending ? "Importing…" : "Import"}
      </button>
    </form>
  );
}
