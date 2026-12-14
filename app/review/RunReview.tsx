"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { runReviewNow } from "@/lib/actions";
import { TOTAL_WEEKS } from "@/lib/program";

export default function RunReview({ currentWeek }: { currentWeek: number }) {
  const router = useRouter();
  const [week, setWeek] = useState(currentWeek);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="card p-4 space-y-2">
      <div className="flex gap-2">
        <select className="input !w-28" value={week} onChange={(e) => setWeek(Number(e.target.value))} disabled={pending}>
          {Array.from({ length: TOTAL_WEEKS }, (_, i) => i + 1).map((w) => (
            <option key={w} value={w}>Week {w}</option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-primary flex-1"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await runReviewNow(week);
              if (res.ok) router.refresh();
              else setError(res.error);
            })
          }
        >
          {pending ? "Analysing… (~30 s)" : "Run review now"}
        </button>
      </div>
      {error && <p className="text-xs" style={{ color: "var(--red)" }}>⚠ {error}</p>}
    </div>
  );
}
