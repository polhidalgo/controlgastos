"use client";

import { useState } from "react";

/** RPE 1–10 as big tap targets, posted as a normal form field. Tap the selected value again to clear it. */
export default function RpePicker({ name, defaultValue, label = "RPE" }: { name: string; defaultValue?: number | string | null; label?: string }) {
  const [value, setValue] = useState<number | null>(defaultValue != null && defaultValue !== "" ? Number(defaultValue) : null);
  return (
    <fieldset className="space-y-1">
      <legend className="label mb-1">
        {label} <span className="font-semibold">(1 easy · 10 max)</span>
      </legend>
      <input type="hidden" name={name} value={value ?? ""} />
      <div className="grid grid-cols-5 gap-1.5">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setValue(value === v ? null : v)}
            aria-pressed={value === v}
            className="h-11 rounded-full text-sm font-extrabold border-2 transition-all active:scale-90"
            style={value === v ? { background: "var(--yellow)", borderColor: "var(--ink)", color: "var(--ink)" } : { borderColor: "var(--border)", color: "var(--ink)" }}
          >
            {v}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
