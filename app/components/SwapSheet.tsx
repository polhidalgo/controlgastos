"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type CatalogEntry = { name: string; block: string; video: string | null; contactsPerSet?:number };

/**
 * ⇄ Swap: pick what you really did instead of the planned exercise — your earlier swaps, the same block of the
 * program, any program exercise, or a name you type.
 */
export default function SwapSheet({
  planned,
  plannedBlock,
  current,
  catalog,
  yourSwaps,
  onPick,
  onClose,
}: {
  planned: string;
  plannedBlock: string;
  /** The exercise swapped in now, if any. */
  current: string | null;
  catalog: CatalogEntry[];
  /** Names used in earlier swaps, most recent first. */
  yourSwaps: string[];
  /** A name, or null to go back to the plan. */
  onPick: (name: string | null) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [mounted, setMounted] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    setMounted(true);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, []);

  const q = query.trim().replace(/\s+/g, " ");
  const match = (name: string) => !q || name.toLowerCase().includes(q.toLowerCase());
  const sections = useMemo(() => {
    const skip = new Set([planned, current ?? ""]);
    const seen = new Set<string>();
    const take = (names: string[]) =>
      names.filter((n) => {
        if (skip.has(n) || seen.has(n) || !match(n)) return false;
        seen.add(n);
        return true;
      });
    const yours = take(yourSwaps);
    const sameBlock = take(catalog.filter((c) => c.block === plannedBlock).map((c) => c.name));
    const all = take(catalog.map((c) => c.name).sort((a, b) => a.localeCompare(b)));
    return [
      { title: "Your swaps", names: yours },
      { title: `Same block · ${plannedBlock}`, names: sameBlock },
      { title: q ? "Program exercises" : "All program exercises", names: all },
    ].filter((s) => s.names.length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, planned, plannedBlock, current, catalog, yourSwaps]);
  const exact = q && [planned, ...catalog.map((c) => c.name), ...yourSwaps].some((n) => n.toLowerCase() === q.toLowerCase());

  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col justify-end" role="dialog" aria-modal="true" aria-label="Swap exercise">
      <button type="button" className="absolute inset-0 w-full h-full cursor-default" style={{ background: "rgba(20,20,20,0.45)" }} aria-label="Close" onClick={onClose} />
      <div className="relative rounded-t-3xl flex flex-col max-h-[85dvh] animate-pop" style={{ background: "var(--bg)" }}>
        <div className="px-5 pt-4 pb-3 space-y-3 border-b" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xl font-extrabold tracking-tight">⇄ Swap exercise</p>
            <button type="button" className="pill !py-1.5 !px-3.5 text-xs min-h-9" onClick={onClose}>
              Close
            </button>
          </div>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Planned: <b style={{ color: "var(--ink)" }}>{planned}</b>
            {current && (
              <>
                {" "}· now <b style={{ color: "var(--ink)" }}>{current}</b>
              </>
            )}
          </p>
          <input
            className="input"
            type="search"
            enterKeyHint="done"
            placeholder="Search or type what you did"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search exercises"
          />
        </div>
        <div className="overflow-y-auto overscroll-contain px-5 pt-3 space-y-4" style={{ paddingBottom: "calc(1.5rem + env(safe-area-inset-bottom))" }}>
          {current && (
            <button type="button" className="btn btn-outline btn-sm w-full" onClick={() => onPick(null)}>
              Undo swap — back to {planned}
            </button>
          )}
          {q && !exact && q.length <= 80 && (
            <button type="button" className="btn btn-yellow btn-sm w-full text-left" onClick={() => onPick(q)}>
              Use “{q}”
            </button>
          )}
          {sections.map((s) => (
            <div key={s.title}>
              <p className="label mb-1.5">{s.title}</p>
              <ul className="divide-y rounded-2xl overflow-hidden card" style={{ borderColor: "var(--border)" }}>
                {s.names.map((name) => (
                  <li key={name} style={{ borderColor: "var(--border)" }}>
                    <button type="button" className="w-full text-left px-4 py-3 text-[0.95rem] font-semibold min-h-11 active:bg-[var(--surface-2)]" onClick={() => onPick(name)}>
                      {name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {!sections.length && !q && <p className="text-sm" style={{ color: "var(--muted)" }}>No exercises.</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
