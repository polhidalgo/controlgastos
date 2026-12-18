import ReactMarkdown from "react-markdown";
import { changeReviewSchedule } from "@/lib/actions";
import { getReviews, priorReviews, reviewPreferences } from "@/lib/data";
import { prettyDate, programWeek, todayISO } from "@/lib/dates";
import { getActiveProgram } from "@/lib/active-program";
import { Art, Chevron, PageHeader, Poster } from "../components/ui";
import RunReview from "./RunReview";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function ReviewPage() {
  const program = await getActiveProgram();
  const [reviews, prefs, versions] = await Promise.all([getReviews(program.id), reviewPreferences(), priorReviews(program.id)]);
  const current = Math.min(Math.max(programWeek(program.startDate, todayISO()), 0), program.weeks);

  return (
    <div className="space-y-7">
      <PageHeader
        title="Review"
        badge={prefs.scheduled ? "Sundays 8 pm" : "Manual only"}
        lead={
          prefs.scheduled
            ? "Sunday reviews run at 8 pm Brisbane time. Automatic reviews exclude notes and previous recommendations."
            : "Automatic reviews are off. Preview any started week to request a review."
        }
      />

      <div className="relative z-20 animate-slide-up" style={{ animationDelay: "80ms" }}>
        {prefs.available && prefs.allowed && (
          <form action={changeReviewSchedule} className="flex flex-wrap items-center gap-3 mb-5">
            <label className="flex items-center gap-2 text-sm font-semibold">
              <input type="checkbox" name="scheduled" defaultChecked={prefs.scheduled} />
              Send weekly data to Groq on Sundays
            </label>
            <button className="pill" type="submit">
              Save schedule
            </button>
          </form>
        )}
        {!prefs.available && (
          <p className="text-sm mb-3">
            Historical settings are approximate. Apply database migration 0006 to enable history, review versions and schedule
            controls.
          </p>
        )}
        {current > 0 ? (
          <RunReview key={program.id} currentWeek={current} programId={program.id} reviewed={reviews.map((r) => r.week)} />
        ) : (
          <p>Reviews become available when week 1 starts.</p>
        )}
      </div>

      {reviews.length === 0 && (
        <div className="card p-2.5">
          <Poster
            tone="yellow"
            art="ring"
            eyebrow="Weekly review"
            title="Nothing yet."
            sub="Your saved reviews will appear here."
            height={260}
            artSize={190}
          />
        </div>
      )}

      <div className="space-y-4 stagger">
        {reviews.map((r, i) => (
          <details key={r.week} open={i === 0} className={`card group ${i === 0 ? "card-featured" : ""}`}>
            <summary className="p-5 md:p-6 cursor-pointer list-none flex items-center justify-between gap-3">
              <div className="flex items-center gap-4 min-w-0">
                <Art
                  name={i === 0 ? "ring" : "sphere"}
                  className="w-12 h-12 object-contain shrink-0 transition-transform group-hover:rotate-12"
                />
                <div className="min-w-0">
                  <p className="text-2xl font-extrabold tracking-tight flex items-center gap-2">
                    Week {r.week} {i === 0 && <span className="badge-new">New</span>}
                  </p>
                  <p className="text-sm mt-0.5" style={{ color: "var(--muted)" }}>
                    Week of {prettyDate(r.weekStart)}
                  </p>
                  <p className="text-xs" style={{ color: "var(--muted)" }}>
                    {r.source === "schedule" ? "Sunday run" : "Run by hand"} ·{" "}
                    {r.createdAt.toLocaleString("en-AU", {
                      timeZone: "Australia/Brisbane",
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </p>
                </div>
              </div>
              <span className="flex items-center gap-2 shrink-0">
                <span className="chip hidden sm:inline-flex">{r.model}</span>
                <span
                  className="w-8 h-8 rounded-full border-2 flex items-center justify-center transition-transform group-open:rotate-180"
                  style={{ borderColor: "var(--ink)" }}
                >
                  <Chevron />
                </span>
              </span>
            </summary>
            <div className="px-5 pb-6 md:px-8 prose-review max-w-3xl">
              <ReactMarkdown skipHtml disallowedElements={["img"]}>
                {r.content}
              </ReactMarkdown>
              {versions
                .filter((v) => v.week === r.week)
                .map((v) => (
                  <details key={v.id} className="mt-4">
                    <summary className="cursor-pointer text-sm">
                      Previous review · {new Date(v.saved).toLocaleString("en-AU", { timeZone: "Australia/Brisbane" })} · {v.model}
                    </summary>
                    <ReactMarkdown skipHtml disallowedElements={["img"]}>
                      {v.content}
                    </ReactMarkdown>
                    <details>
                      <summary>Previous input</summary>
                      <pre className="text-xs whitespace-pre-wrap overflow-auto">{v.input_summary}</pre>
                    </details>
                  </details>
                ))}
              <details className="mt-5">
                <summary className="pill !py-1 !px-3 text-xs cursor-pointer">Data sent to the agent</summary>
                <pre
                  className="mt-3 text-[11px] whitespace-pre-wrap rounded-2xl p-4 overflow-x-auto"
                  style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                >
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
