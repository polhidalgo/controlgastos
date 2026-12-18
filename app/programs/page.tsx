import Link from "next/link";
import { listPrograms } from "@/lib/active-program";
import { prettyDate, programWeek, todayISO, weekDayDate } from "@/lib/dates";
import { currentProgramDefinition } from "@/lib/program-format/current";
import { Arrow, PageHeader, Toast } from "../components/ui";
import ImportProgram from "./ImportProgram";

export const dynamic = "force-dynamic";

const STATUS = {
  active: { label: "In use", className: "badge-new", style: { background: "var(--ink)" } },
  draft: { label: "Draft", className: "badge-yellow", style: undefined },
  finished: { label: "Finished", className: "pill !py-0.5 !px-2.5 text-xs", style: undefined },
} as const;

export default async function ProgramsPage({ searchParams }: { searchParams: Promise<{ scheduled?:string; activated?: string; deleted?: string }> }) {
  const [{ activated, deleted,scheduled }, rows] = await Promise.all([searchParams, listPrograms()]);
  const today = todayISO();

  return (
    <div className="space-y-7">
      <PageHeader
        back={{ href: "/program", label: "Program" }}
        title="Programs"
        badge="📥 Import"
        lead="Write the next block in the template, import it, check the preview and start it on a Monday. Your 1RMs and exercise history carry over."
      />
      {scheduled && <Toast text="Start scheduled. Current program stays active until Monday."/>}
      {activated && <Toast text="Program started" />}
      {deleted && <Toast text="Draft deleted" />}

      <div className="grid gap-5 md:grid-cols-[1fr_1.2fr] items-start [&>*]:min-w-0">
        <section className="card p-5 md:p-7 space-y-4">
          <div>
            <p className="text-xl font-extrabold tracking-tight">Import a program</p>
            <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>
              Any number of weeks and sessions, your own sets and exercises. Nothing changes until you start it: it is saved as a draft to preview first.
            </p>
          </div>
          <ImportProgram />
          <div className="flex flex-wrap gap-2 pt-1">
            <a href="/api/program/export?blank=1" download className="pill text-xs">⬇ Blank template</a>
            <a href="/api/program/export" download className="pill text-xs">⬇ Current program + progress</a>
          </div>
        </section>

        <section className="card p-5 md:p-7">
          <p className="text-xl font-extrabold tracking-tight mb-2">Your programs</p>
          <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
            {rows.map((r) => {
              const def = r.definition ?? currentProgramDefinition();
              const st = STATUS[r.status];
              const start = r.startDate;
              const end = start ? weekDayDate(start, def.weeks, 6) : null;
              const week = start ? programWeek(start, today) : null;
              const when =
                r.status === "draft"
                  ? start ? `Scheduled for ${prettyDate(start)}` : `Imported ${prettyDate(r.createdAt.toISOString().slice(0, 10))}${r.sourceName ? ` · ${r.sourceName}` : ""}`
                  : start && end
                    ? `${prettyDate(start)} – ${prettyDate(end)}${r.status === "active" && week != null ? (week < 1 ? " · starts soon" : week <= def.weeks ? ` · week ${week} of ${def.weeks}` : " · complete") : ""}`
                    : "";
              return (
                <li key={r.id} className="py-3.5" style={{ borderColor: "var(--border)" }}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-bold leading-snug">{r.name}</p>
                      <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                        {def.weeks} weeks · {def.sessions.length} session{def.sessions.length === 1 ? "" : "s"}/week
                        {when ? ` · ${when}` : ""}
                      </p>
                    </div>
                    <span className={`${st.className} shrink-0`} style={st.style}>{r.status==="draft" && start ? "Scheduled" : st.label}</span>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-2.5">
                    <Link href={`/programs/${r.id}`} className={`btn btn-sm ${r.status === "draft" ? "btn-primary" : "btn-outline"}`}>
                      {r.status === "draft" ? "Preview & start" : "View"} <Arrow />
                    </Link>
                    {r.status !== "draft" && (
                      <a href={`/api/program/export?id=${r.id}`} download className="btn btn-sm btn-outline">⬇ Export</a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
