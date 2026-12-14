"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { runReviewNow } from "@/lib/actions";
import { TOTAL_WEEKS } from "@/lib/program";
import { CheckIcon, Chevron } from "../components/ui";

export default function RunReview({ currentWeek, reviewed }: { currentWeek: number; reviewed: number[] }) {
  const router = useRouter();
  const [week, setWeek] = useState(currentWeek);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <div ref={ref} className="relative">
          <button
            type="button"
            className="btn btn-primary min-w-40 justify-between"
            onClick={() => setOpen((o) => !o)}
            disabled={pending}
            aria-expanded={open}
          >
            <span className="flex items-center gap-2">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
                <path d="M4 7h16M7 12h10M10 17h4" />
              </svg>
              Week {week}
            </span>
            <Chevron className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>

          {open && (
            <div className="animate-pop absolute left-0 top-[calc(100%+0.5rem)] z-50 w-[16rem] rounded-[1.4rem] bg-white shadow-[0_24px_60px_-20px_rgba(0,0,0,0.35)] border overflow-hidden" style={{ borderColor: "var(--border)" }}>
              <ul className="p-2 max-h-80 overflow-y-auto">
                {Array.from({ length: TOTAL_WEEKS }, (_, i) => i + 1).map((w) => (
                  <li key={w}>
                    <button
                      type="button"
                      onClick={() => {
                        setWeek(w);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 rounded-full px-3 py-2 text-left font-semibold ${w === week ? "" : "hover:bg-[var(--surface-2)]"}`}
                      style={w === week ? { background: "var(--yellow)" } : undefined}
                    >
                      <span
                        className="w-5 h-5 rounded-[5px] border-2 flex items-center justify-center shrink-0"
                        style={w === week ? { background: "var(--ink)", borderColor: "var(--ink)", color: "#fff" } : { borderColor: "#b9b4a7" }}
                      >
                        {w === week && <CheckIcon size={11} />}
                      </span>
                      Week {w}
                      {reviewed.includes(w) && <span className="ml-auto chip !text-[10px]">reviewed</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn btn-yellow"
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
          {pending ? (
            <>
              <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" /> Analysing… (~30 s)
            </>
          ) : (
            "Run review now"
          )}
        </button>
      </div>
      {error && <p className="text-sm font-semibold" style={{ color: "var(--red)" }}>⚠ {error}</p>}
    </div>
  );
}
