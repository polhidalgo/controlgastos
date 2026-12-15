import ReactMarkdown from "react-markdown";
import { getReviews, getSettings } from "@/lib/data";
import { prettyDate, programWeek, todayISO } from "@/lib/dates";
import { getActiveProgram } from "@/lib/active-program";
import { Art, Chevron, PageHeader, Poster } from "../components/ui";
import RunReview from "./RunReview";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function ReviewPage() {
  const [settings, reviews, program] = await Promise.all([getSettings(), getReviews(), getActiveProgram()]);
  const current = Math.min(Math.max(programWeek(settings.startDate, todayISO()), 1), program.weeks);

  return (
    <div className="space-y-7">
      <PageHeader
        title="Review"
        badge="✨ Sundays 8 pm"
        lead="Every Sunday night (Brisbane) the week is sent to the coach agent for a detailed analysis. Or run it now."
      />

      <div className="relative z-20 animate-slide-up" style={{ animationDelay: "80ms" }}>
        <RunReview currentWeek={current} weeks={program.weeks} reviewed={reviews.map((r) => r.week)} />
      </div>

      {reviews.length === 0 && (
        <div className="card p-2.5">
          <Poster tone="yellow" art="ring" eyebrow="Weekly review" title="Nothing yet." sub="The first review arrives on Sunday night — or run it now." height={260} artSize={190} />
        </div>
      )}

      <div className="space-y-4 stagger">
        {reviews.map((r, i) => (
          <details key={r.week} open={i === 0} className={`card group ${i === 0 ? "card-featured" : ""}`}>
            <summary className="p-5 md:p-6 cursor-pointer list-none flex items-center justify-between gap-3">
              <div className="flex items-center gap-4 min-w-0">
                <Art name={i === 0 ? "ring" : "sphere"} className="w-12 h-12 object-contain shrink-0 transition-transform group-hover:rotate-12" />
                <div className="min-w-0">
                  <p className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
                    Week {r.week} {i === 0 && <span className="badge-new">New</span>}
                  </p>
                  <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>Week of {prettyDate(r.weekStart)}</p>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    {r.source === "schedule" ? "Sunday run" : "Run by hand"} ·{" "}
                    {r.createdAt.toLocaleString("en-AU", { timeZone: "Australia/Brisbane", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                  </p>
                </div>
              </div>
              <span className="flex items-center gap-2 shrink-0">
                <span className="chip hidden sm:inline-flex">{r.model}</span>
                <span className="w-8 h-8 rounded-full border-2 flex items-center justify-center transition-transform group-open:rotate-180" style={{ borderColor: "var(--ink)" }}>
                  <Chevron />
                </span>
              </span>
            </summary>
            <div className="px-5 pb-6 md:px-8 prose-review max-w-3xl">
              <ReactMarkdown>{r.content}</ReactMarkdown>
              <details className="mt-5">
                <summary className="pill !py-1 !px-3 text-xs cursor-pointer">Data sent to the agent</summary>
                <pre className="mt-3 text-[11px] whitespace-pre-wrap rounded-2xl p-4 overflow-x-auto" style={{ background: "var(--surface-2)", color: "var(--muted)" }}>
                  {r.inputSummary}
                </pre>
              </details>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
