import type { StandardResult } from "@/lib/program-format/standards";

/** The program's strength standards with a bar to each goal (Guide and Progress). */
export default function StandardsList({ rows }: { rows: StandardResult[] }) {
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {rows.map((s) => (
        <li key={s.label} className="text-sm well p-3.5">
          <div className="flex justify-between gap-2">
            <span className="font-bold">{s.label}</span>
            <span className="min-w-0 max-w-[55%] text-right" style={{ color: "var(--muted)" }}>{s.target}</span>
          </div>
          {s.goalText && <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>Goal for you: {s.goalText}</p>}
          {s.pct != null ? (
            <>
              <div className="mt-2 h-2.5 rounded-full overflow-hidden bg-white" role="img" aria-label={`${s.pct}% of the goal`}>
                <div className="h-full rounded-full" style={{ width: `${Math.min(100, s.pct)}%`, background: s.pct >= 100 ? "var(--ink)" : "var(--yellow)" }} />
              </div>
              <p className="text-xs mt-1 font-semibold">
                {s.mineText} · {s.pct}%{s.pct >= 100 ? " ✓" : ""}
              </p>
            </>
          ) : (
            <p className="text-xs mt-2 font-semibold" style={{ color: "var(--muted)" }}>No 1RM yet — it fills in from your sets.</p>
          )}
        </li>
      ))}
    </ul>
  );
}
