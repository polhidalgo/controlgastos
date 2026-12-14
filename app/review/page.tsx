import ReactMarkdown from "react-markdown";
import { getReviews, getSettings } from "@/lib/data";
import { prettyDate, programWeek, todayISO } from "@/lib/dates";
import { TOTAL_WEEKS } from "@/lib/program";
import RunReview from "./RunReview";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function ReviewPage() {
  const [settings, reviews] = await Promise.all([getSettings(), getReviews()]);
  const current = Math.min(Math.max(programWeek(settings.startDate, todayISO()), 1), TOTAL_WEEKS);

  return (
    <div className="space-y-4 animate-slide-up">
      <div>
        <h1 className="text-2xl font-bold">Weekly review</h1>
        <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
          Every Sunday at 8 pm (Brisbane) the week is sent to the coach agent (Groq) for a detailed analysis.
        </p>
      </div>

      <RunReview currentWeek={current} />

      {reviews.length === 0 && (
        <div className="card p-6 text-center text-sm" style={{ color: "var(--muted)" }}>
          No reviews yet. The first one arrives on Sunday night — or run it now.
        </div>
      )}

      {reviews.map((r, i) => (
        <details key={r.week} open={i === 0} className="card">
          <summary className="p-4 cursor-pointer list-none flex items-center justify-between">
            <div>
              <p className="font-semibold">Week {r.week}</p>
              <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                Week of {prettyDate(r.weekStart)} · {r.source === "schedule" ? "scheduled" : "manual"} ·{" "}
                {r.createdAt.toLocaleString("en-AU", { timeZone: "Australia/Brisbane", dateStyle: "medium", timeStyle: "short" })}
              </p>
            </div>
            <span className="chip">{r.model}</span>
          </summary>
          <div className="px-4 pb-4 prose-review text-sm">
            <ReactMarkdown>{r.content}</ReactMarkdown>
            <details className="mt-4">
              <summary className="text-xs cursor-pointer" style={{ color: "var(--muted)" }}>Data sent to the agent</summary>
              <pre className="mt-2 text-[11px] whitespace-pre-wrap rounded-xl p-3 overflow-x-auto" style={{ background: "var(--surface-2)", color: "var(--muted)" }}>
                {r.inputSummary}
              </pre>
            </details>
          </div>
        </details>
      ))}
    </div>
  );
}
