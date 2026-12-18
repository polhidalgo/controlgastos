"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { clearLegacy, flush, resolveIssue, startAutoSync, subscribe, type SyncState } from "@/lib/offline-queue";
import type { RecordState } from "@/lib/offline-store";
import { mergeSet, type Version } from "@/lib/sync-protocol";

function useQueue() {
  const [state, setState] = useState<SyncState | null>(null);
  useEffect(() => {
    const unsubscribe = subscribe(setState);
    startAutoSync();
    return unsubscribe;
  }, []);
  return state;
}

function download(data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "sc-unsent-changes.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const describe = (v: Version) => {
  if (v == null) return "Empty";
  if (typeof v !== "object") return String(v);
  return Object.entries(v)
    .map(([k, value]) => `${k} = ${value ?? "–"}`)
    .join(" · ");
};

function Issue({ row }: { row: RecordState }) {
  const { op, issue } = row;
  const [busy, setBusy] = useState(false);
  if (!issue) return null;
  const start = op.type === "start";
  const conflict = issue.status === "conflict";
  const merged = conflict ? mergeSet(op, issue.remote) : null;
  const resolve = async (choice: "server" | "device" | "merge") => {
    if (!navigator.onLine) return window.alert("Reconnect before resolving a saved version.");
    if (!conflict && !window.confirm(start ? "Discard this unsent session and all its local edits?" : "Discard this local change?"))
      return;
    setBusy(true);
    try {
      await resolveIssue(row, choice);
      window.location.reload();
    } catch {
      window.alert("Still pending. Check the unsaved changes before trying again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 py-3 border-t border-black/10 text-sm break-words">
      <p className="font-bold">
        Week {op.week} · {op.day} · {op.type} {"exerciseKey" in op && op.exerciseKey}
        {op.type === "set" && ` · set ${op.setNumber}`}
      </p>
      <p>{issue.reason}</p>
      <p>
        <b>This device</b> · {describe(op.value)}
      </p>
      {conflict && (
        <p>
          <b>Server</b> · {describe(issue.remote)}
        </p>
      )}
      {merged && (
        <p>
          <b>Combined</b> · {describe(merged)}
        </p>
      )}
      <p className="text-xs">Program {op.programId.slice(-8)}</p>
      <div className="flex flex-wrap gap-2">
        {merged && (
          <button className="pill" disabled={busy} onClick={() => resolve("merge")}>
            Combine changes
          </button>
        )}
        {conflict && !start && (
          <button className="pill" disabled={busy} onClick={() => resolve("device")}>
            Keep device version
          </button>
        )}
        <button className="pill" disabled={busy} onClick={() => resolve("server")}>
          {conflict ? (start ? "Use existing session" : "Use server version") : "Discard local change"}
        </button>
      </div>
    </div>
  );
}

export function StartProgramButton() {
  const state = useQueue();
  const blocked = !state?.initialized || state.waiting.length > 0 || state.legacy.length > 0 || state.legacyError;
  return (
    <div>
      <button disabled={blocked} className="btn btn-primary disabled:opacity-50">
        Start program
      </button>
      {state?.initialized && blocked && <p className="text-sm mt-2">Sync or review this device’s unsaved changes before switching.</p>}
    </div>
  );
}

export default function SyncNotice() {
  const q = useQueue();
  const path = usePathname();
  if (!q) return null;
  const warning = q.needsLogin || q.volatile || q.legacyError || q.legacy.length || q.issues.length;
  if (!warning && (!q.pending || (path.startsWith("/session/") && !q.offline))) return null;
  return (
    <section className="card mb-5 p-4 space-y-2 text-sm" aria-label="Sync status">
      <p aria-live="polite" className="font-bold">
        {q.issues.length
          ? "Changes need review"
          : q.pending
            ? q.offline
              ? "Waiting for connection"
              : "Syncing changes"
            : "Device storage"}
        {q.pending > 0 && ` · ${q.pending} pending`}
      </p>
      {q.volatile && <p>Device storage unavailable. Keep this tab open until your changes sync or download them now.</p>}
      {q.needsLogin && (
        <a href="/login" className="underline">
          Sign in again to sync your changes
        </a>
      )}
      {q.legacyError && <p>Could not check this device for edits from older versions.</p>}
      {q.legacy.length > 0 && (
        <details>
          <summary className="font-bold cursor-pointer">{q.legacy.length} changes from an older version</summary>
          <p className="my-2">
            These changes have no reliable program ID. Download them, check against the original session, and copy any missing entries
            before clearing.
          </p>
          <pre className="whitespace-pre-wrap break-all max-h-48 overflow-auto text-xs">{JSON.stringify(q.legacy, null, 2)}</pre>
          <button
            className="pill"
            onClick={() => {
              if (window.confirm("Have you recovered these changes? Remove the old copies from this device?"))
                void clearLegacy(q.legacy).catch(() => window.alert("Could not remove old copies."));
            }}
          >
            Clear reviewed copies
          </button>
        </details>
      )}
      {q.issues.map((row) => (
        <Issue key={row.key} row={row} />
      ))}
      <div className="flex gap-2 flex-wrap">
        {q.pending > 0 && (
          <button className="pill" disabled={q.syncing} onClick={() => void flush()}>
            Sync now
          </button>
        )}
        {(q.waiting.length > 0 || q.legacy.length > 0) && (
          <button className="pill" onClick={() => download({ changes: q.waiting, older: q.legacy })}>
            Download unsaved changes
          </button>
        )}
      </div>
    </section>
  );
}
