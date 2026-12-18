"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { previewReview, runReviewNow } from "@/lib/actions";
import { CheckIcon, Chevron } from "../components/ui";

export default function RunReview({
  currentWeek,
  programId,
  reviewed,
}: {
  currentWeek: number;
  programId: string;
  reviewed: number[];
}) {
  const router = useRouter();
  const [includeNotes, setNotes] = useState(false);
  const [preview, setPreview] = useState<{ summary: string; digest: string } | null>(null);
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
    <div className="space-y-3">
      <p className="text-sm">
        Groq receives your program, training history, loads, bodyweight, readiness, heart rate summaries and recorded protocols. Check
        the exact text below before sending.
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeNotes}
          disabled={pending}
          onChange={(e) => {
            setNotes(e.target.checked);
            setPreview(null);
            setError(null);
          }}
        />
        Include exercise and session notes and prior recommendations for this review
      </label>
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
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.4}
                strokeLinecap="round"
              >
                <path d="M4 7h16M7 12h10M10 17h4" />
              </svg>
              Week {week}
            </span>
            <Chevron className={`transition-transform ${open ? "rotate-180" : ""}`} />
          </button>

          {open && (
            <div
              className="animate-pop absolute left-0 top-[calc(100%+0.5rem)] z-50 w-[16rem] rounded-[1.4rem] bg-white shadow-[0_24px_60px_-20px_rgba(0,0,0,0.35)] border overflow-hidden"
              style={{ borderColor: "var(--border)" }}
            >
              <ul className="p-2 max-h-80 overflow-y-auto">
                {Array.from({ length: currentWeek }, (_, i) => i + 1).map((w) => (
                  <li key={w}>
                    <button
                      type="button"
                      onClick={() => {
                        setPreview(null);
                        setError(null);
                        setWeek(w);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 rounded-full px-3 py-2 text-left font-semibold ${w === week ? "" : "hover:bg-[var(--surface-2)]"}`}
                      style={w === week ? { background: "var(--yellow)" } : undefined}
                    >
                      <span
                        className="w-5 h-5 rounded-[5px] border-2 flex items-center justify-center shrink-0"
                        style={
                          w === week
                            ? { background: "var(--ink)", borderColor: "var(--ink)", color: "#fff" }
                            : { borderColor: "#b9b4a7" }
                        }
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
              try {
                if (!preview) {
                  const res = await previewReview(week, programId, includeNotes);
                  if (res.ok) setPreview(res);
                  else setError(res.error);
                } else {
                  const res = await runReviewNow(week, programId, includeNotes, preview.digest);
                  setPreview(null);
                  if (res.ok) router.refresh();
                  else setError(res.error);
                }
              } catch {
                setError("Connection lost. Check saved reviews before trying again.");
              }
            })
          }
        >
          {pending ? (
            <>
              <span className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />{" "}
              {preview ? "Analysing…" : "Preparing…"}
            </>
          ) : preview ? (
            "Send to Groq"
          ) : (
            "Preview data"
          )}
        </button>
      </div>
      {preview && (
        <section aria-label="Data to send" className="card p-4">
          <h3 className="font-semibold">Week {week} · Data to send</h3>
          <pre className="mt-2 text-xs whitespace-pre-wrap break-words max-h-80 overflow-auto">{preview.summary}</pre>
          <button className="pill mt-3" disabled={pending} type="button" onClick={() => setPreview(null)}>
            Cancel preview
          </button>
        </section>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold" style={{ color: "var(--red)" }}>
          ⚠ {error}
        </p>
      )}
    </div>
  );
}
