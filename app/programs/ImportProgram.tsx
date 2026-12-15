"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Issue } from "@/lib/program-format/definition";

/** Upload a program .xlsx: a valid file opens its preview (saved as a draft); a broken one lists what to fix. */
export default function ImportProgram() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [issues, setIssues] = useState<Issue[] | null>(null);

  async function upload() {
    const file = input.current?.files?.[0];
    if (!file) return;
    setBusy(true);
    setIssues(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/program/import", { method: "POST", body: fd });
      const data = (await res.json()) as { ok: true; id: string } | { ok: false; issues: Issue[] };
      if (data.ok) router.push(`/programs/${data.id}?imported=1`);
      else setIssues(data.issues);
    } catch {
      setIssues([{ level: "error", sheet: "File", message: "Couldn't upload it. Check the connection and try again." }]);
    } finally {
      setBusy(false);
    }
  }

  const errors = issues?.filter((i) => i.level === "error") ?? [];
  const warnings = issues?.filter((i) => i.level === "warning") ?? [];

  return (
    <div className="space-y-3">
      <label className="block">
        <span className="label">Program file (.xlsx from the template)</span>
        <input
          ref={input}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="input mt-1"
          onChange={(e) => {
            setFileName(e.target.files?.[0]?.name ?? null);
            setIssues(null);
          }}
        />
      </label>
      <button type="button" onClick={upload} disabled={!fileName || busy} className="btn btn-yellow w-full disabled:opacity-50">
        {busy ? "Reading the file…" : "Check and preview"}
      </button>
      {errors.length > 0 && (
        <div className="rounded-2xl p-4 text-sm space-y-2" style={{ background: "#fdecec" }} role="alert">
          <p className="font-extrabold">Not imported — fix {errors.length === 1 ? "this" : `these ${errors.length}`} in the file and upload it again:</p>
          <IssueList issues={errors} />
          {warnings.length > 0 && (
            <>
              <p className="font-bold pt-1">Also worth a look:</p>
              <IssueList issues={warnings} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function IssueList({ issues }: { issues: Issue[] }) {
  const shown = issues.slice(0, 40);
  return (
    <ul className="space-y-1.5">
      {shown.map((i, k) => (
        <li key={k} className="flex gap-2">
          <span className="shrink-0 font-bold tabular-nums">
            {i.sheet}
            {i.row ? ` · row ${i.row}` : ""}
            {i.column ? ` · ${i.column}` : ""}
          </span>
          <span style={{ color: "#3b3934" }}>{i.message}</span>
        </li>
      ))}
      {issues.length > shown.length && <li style={{ color: "var(--muted)" }}>…and {issues.length - shown.length} more.</li>}
    </ul>
  );
}
