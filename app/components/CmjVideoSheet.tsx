"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CAPTURE_MODES, flightFromFrames, type CaptureMode } from "@/lib/cmj";
import { assumedTable, readFrameTable, seekTime, type VideoFrameTable } from "@/lib/video-frames";

const MODE_KEY = "sc-cmj-mode";
const ZOOMS = [1, 2, 3] as const;

/**
 * Measure a CMJ from a video on the phone: step frame by frame, mark take-off and landing, get the height from
 * the flight time. The video never leaves the device.
 */
export default function CmjVideoSheet({
  current,
  onUse,
  onClose,
}: {
  current?: string | null;
  onUse: (cm: number) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<CaptureMode>("slomo240");
  const [src, setSrc] = useState<string | null>(null);
  const [fileTable, setFileTable] = useState<VideoFrameTable | null>(null);
  const [table, setTable] = useState<VideoFrameTable | null>(null);
  const [loading, setLoading] = useState(false);
  const [frame, setFrame] = useState(0);
  const [takeoff, setTakeoff] = useState<number | null>(null);
  const [landing, setLanding] = useState<number | null>(null);
  const [zoom, setZoom] = useState<(typeof ZOOMS)[number]>(1);
  const [origin, setOrigin] = useState({ x: 50, y: 85 });
  const [manual, setManual] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const resultCard = useRef<HTMLDivElement>(null);
  const seeking = useRef(false);
  const pending = useRef<number | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(MODE_KEY) as CaptureMode | null;
      if (saved && CAPTURE_MODES.some((m) => m.key === saved)) setMode(saved);
    } catch {}
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => () => (src ? URL.revokeObjectURL(src) : undefined), [src]);

  const pickMode = (m: CaptureMode) => {
    setMode(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {}
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setLoading(true);
    setTakeoff(null);
    setLanding(null);
    setFrame(0);
    setTable(null);
    tableRef.current = null;
    setFileTable(await readFrameTable(file).catch(() => null));
    setSrc(URL.createObjectURL(file));
  };

  // Seeks are queued: rapid taps only seek to the latest frame asked for.
  const tableRef = useRef<VideoFrameTable | null>(null);
  const runSeek = useCallback(() => {
    const v = video.current;
    const t = tableRef.current;
    if (!v || !t || pending.current == null) return;
    const i = pending.current;
    pending.current = null;
    seeking.current = true;
    v.currentTime = seekTime(t, i);
    window.setTimeout(() => {
      if (seeking.current) {
        seeking.current = false;
        runSeek();
      }
    }, 1500);
  }, []);

  const goTo = useCallback(
    (i: number) => {
      const t = tableRef.current;
      if (!t) return;
      const f = Math.max(0, Math.min(t.times.length - 1, Math.round(i)));
      setFrame(f);
      pending.current = f;
      if (!seeking.current) runSeek();
    },
    [runSeek],
  );

  const onSeeked = () => {
    seeking.current = false;
    if (pending.current != null) runSeek();
  };

  const onMetadata = () => {
    const v = video.current;
    if (!v) return;
    setLoading(false);
    if (!fileTable && !Number.isFinite(v.duration)) {
      setError("This video can't be read. Try another clip.");
      return;
    }
    const t = fileTable ?? assumedTable(v.duration);
    tableRef.current = t;
    setTable(t);
    // iOS only paints frames after the video has played once; then show frame 1.
    v.play()
      .then(() => v.pause())
      .catch(() => {})
      .finally(() => {
        seeking.current = false;
        goTo(0);
      });
  };

  // Desktop: arrow keys step frames (shift = 10).
  useEffect(() => {
    if (!table) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      if (e.key === "ArrowRight") goTo(frame + (e.shiftKey ? 10 : 1));
      else if (e.key === "ArrowLeft") goTo(frame - (e.shiftKey ? 10 : 1));
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [table, frame, goTo]);


  const result = table && takeoff != null && landing != null ? flightFromFrames(table, takeoff, landing, mode) : null;
  const n = table?.times.length ?? 0;
  const pct = (i: number) => `${(i / Math.max(1, n - 1)) * 100}%`;
  const captureFps = CAPTURE_MODES.find((m) => m.key === mode)?.fps ?? null;
  const slowExport = !!table && captureFps != null && table.fps < captureFps * 0.75;
  const manualCm = Number(manual.replace(",", "."));

  // Portal to <body>: cards above may create their own stacking context and clip a fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-[70] flex flex-col" style={{ background: "var(--bg)" }} role="dialog" aria-modal="true" aria-label="CMJ from video">
      <header
        className="flex items-center justify-between gap-3 px-4 pb-3 border-b"
        style={{ borderColor: "var(--border)", paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
      >
        <div>
          <p className="text-lg font-extrabold tracking-tight leading-tight">CMJ from video</p>
          <p className="text-xs" style={{ color: "var(--muted)" }}>Mark take-off and landing — the video stays on your phone</p>
        </div>
        <button type="button" onClick={onClose} className="w-10 h-10 rounded-full text-lg font-bold border-2 shrink-0" style={{ borderColor: "var(--ink)" }} aria-label="Close">
          ✕
        </button>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-xl mx-auto w-full p-4 space-y-4" style={{ paddingBottom: "calc(2.5rem + env(safe-area-inset-bottom))" }}>
          <div className="space-y-2">
            <span className="label">Recorded as</span>
            <div className="flex flex-wrap gap-2">
              {CAPTURE_MODES.map((m) => (
                <button key={m.key} type="button" className="pill" data-active={mode === m.key} onClick={() => pickMode(m.key)}>
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {!src ? (
            <>
              <label className="block cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition-colors hover:bg-[var(--surface-2)]" style={{ borderColor: "#cfc9ba" }}>
                <input type="file" accept="video/*" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
                <span className="block text-3xl">🎬</span>
                <span className="block font-bold mt-1">Choose the jump video</span>
                <span className="block text-xs mt-0.5" style={{ color: "var(--muted)" }}>Slo-mo 240 fps gives ±0.5 cm per frame</span>
              </label>
              <details className="well px-4 py-3 text-sm">
                <summary className="font-bold cursor-pointer">How to film it</summary>
                <ul className="mt-2 space-y-1.5 list-disc pl-5" style={{ color: "var(--muted)" }}>
                  <li>Camera → <b>Slo-mo</b> (240 fps: Settings → Camera → Record Slo-mo), back camera.</li>
                  <li>Phone on the floor, 1.5–2 m away, side-on, feet in frame, good light.</li>
                  <li>Record, wait ~2 s, jump, wait ~2 s, stop: the start and end of a Slo-mo clip play at normal speed.</li>
                  <li>Hands on hips. Land with straight legs, the same way you took off.</li>
                  <li><b>Take-off</b>: first frame with both feet in the air. <b>Landing</b>: first frame a foot touches.</li>
                </ul>
              </details>
              <div className="card p-4 space-y-2">
                <span className="label">Or type it</span>
                <div className="flex gap-2">
                  <input className="input" inputMode="decimal" placeholder="cm" value={manual} onChange={(e) => setManual(e.target.value)} />
                  <button type="button" className="btn btn-primary btn-sm shrink-0" disabled={!(manualCm > 0)} onClick={() => onUse(Math.round(manualCm * 10) / 10)}>
                    Save
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              <div
                className="relative rounded-2xl overflow-hidden bg-black select-none"
                style={{ height: "min(46vh, 520px)" }}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setOrigin({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
                }}
              >
                <video
                  ref={video}
                  src={src}
                  playsInline
                  muted
                  preload="auto"
                  onLoadedMetadata={onMetadata}
                  onSeeked={onSeeked}
                  onError={() => {
                    setLoading(false);
                    setError("This video can't be played in the browser. Try another clip.");
                  }}
                  className="w-full h-full object-contain transition-transform duration-200"
                  style={{ transform: `scale(${zoom})`, transformOrigin: `${origin.x}% ${origin.y}%` }}
                />
                <span className="absolute left-2 top-2 chip tabular-nums" style={{ background: "rgba(0,0,0,0.6)", color: "#fff" }}>
                  {loading ? "Loading…" : `Frame ${frame + 1} / ${n}`}
                </span>
                <div className="absolute right-2 top-2 flex gap-1" onClick={(e) => e.stopPropagation()}>
                  {ZOOMS.map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setZoom(z)}
                      className="w-9 h-9 rounded-full text-xs font-extrabold"
                      style={zoom === z ? { background: "var(--yellow)", color: "var(--ink)" } : { background: "rgba(0,0,0,0.6)", color: "#fff" }}
                    >
                      {z}×
                    </button>
                  ))}
                </div>
                {zoom > 1 && (
                  <span className="absolute left-2 bottom-2 chip" style={{ background: "rgba(0,0,0,0.6)", color: "#fff" }}>
                    Tap to zoom on the feet
                  </span>
                )}
              </div>

              {error && <p className="text-sm font-bold" style={{ color: "var(--red)" }}>⚠ {error}</p>}

              {table && (
                <>
                  <div className="relative pt-1">
                    <input
                      type="range"
                      min={0}
                      max={n - 1}
                      value={frame}
                      onChange={(e) => goTo(Number(e.target.value))}
                      className="w-full accent-[var(--ink)]"
                      aria-label="Frame"
                    />
                    {takeoff != null && <span className="absolute -bottom-1 w-1 h-3 rounded-full -translate-x-1/2" style={{ left: pct(takeoff), background: "var(--blue)" }} />}
                    {landing != null && <span className="absolute -bottom-1 w-1 h-3 rounded-full -translate-x-1/2" style={{ left: pct(landing), background: "var(--red)" }} />}
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {[-10, -1, 1, 10].map((d) => (
                      <button key={d} type="button" onClick={() => goTo(frame + d)} className="btn btn-outline !px-0 h-12 tabular-nums" aria-label={`${d > 0 ? "Forward" : "Back"} ${Math.abs(d)} frame${Math.abs(d) > 1 ? "s" : ""}`}>
                        {d > 0 ? `+${d}` : `−${-d}`}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Mark label="Take-off" hint="first frame in the air" color="var(--blue)" value={takeoff} onSet={() => setTakeoff(frame)} onGo={() => takeoff != null && goTo(takeoff)} />
                    <Mark label="Landing" hint="first frame touching" color="var(--red)" value={landing} onSet={() => {
                        setLanding(frame);
                        requestAnimationFrame(() => resultCard.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
                      }} onGo={() => landing != null && goTo(landing)} />
                  </div>

                  {result && (
                    <div ref={resultCard} className="card card-featured p-5 space-y-3" aria-live="polite">
                      <div className="flex items-end justify-between gap-3">
                        <p>
                          <span className="text-4xl font-extrabold tabular-nums">{result.frames > 0 ? result.heightCm.toFixed(1) : "—"}</span>
                          <span className="text-sm font-bold ml-1" style={{ color: "var(--muted)" }}>cm</span>
                        </p>
                        {current && <p className="text-xs" style={{ color: "var(--muted)" }}>Logged now: {current} cm</p>}
                      </div>
                      <p className="text-sm tabular-nums" style={{ color: "var(--muted)" }}>
                        Flight {Math.round(result.seconds * 1000)} ms · {result.frames} frames at {Math.round(result.effectiveFps)} fps · ±{result.cmPerFrame.toFixed(1)} cm per frame
                      </p>
                      {result.warning && <p className="text-sm font-bold" style={{ color: "var(--red)" }}>⚠ {result.warning}</p>}
                      <button type="button" className="btn btn-yellow w-full text-lg" disabled={result.frames <= 0} onClick={() => {
                        const label = CAPTURE_MODES.find(m => m.key === mode)?.label;
                        if ((slowExport || !table.exact || result.warning) &&
                            !window.confirm(`${label} · ${result.heightCm.toFixed(1)} cm. ${result.warning ?? "Check the recording mode and the take-off and landing frames."} Save this jump?`)) return;
                        onUse(Math.round(result.heightCm * 10) / 10);
                      }}>
                        Use {result.heightCm.toFixed(1)} cm
                      </button>
                    </div>
                  )}

                  <p className="text-xs leading-relaxed" style={{ color: "var(--muted)" }}>
                    {table.codec ? `${table.codec.toUpperCase()} · ` : ""}
                    {table.fps.toFixed(1)} fps file · {n} frames · {table.durationSec.toFixed(1)} s
                    {!table.exact && " · frame table not readable, assuming 30 fps"}
                    <br />
                    {slowExport
                      ? `Slow-motion export: flight time = frames ÷ ${captureFps} fps. Keep the jump inside the slowed part.`
                      : "Flight time from the file's own timestamps."}
                  </p>
                  <button
                    type="button"
                    className="text-xs font-bold underline"
                    onClick={() => {
                      setSrc(null);
                      setTable(null);
                      setFileTable(null);
                      tableRef.current = null;
                      setError(null);
                    }}
                  >
                    Choose another video
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Mark({ label, hint, color, value, onSet, onGo }: { label: string; hint: string; color: string; value: number | null; onSet: () => void; onGo: () => void }) {
  return (
    <div className="rounded-2xl border-2 p-2 space-y-1.5" style={{ borderColor: color }}>
      <button type="button" onClick={onSet} className="btn w-full !py-2.5 text-white" style={{ background: color }}>
        Set {label.toLowerCase()}
      </button>
      <button type="button" onClick={onGo} disabled={value == null} className="w-full text-xs tabular-nums" style={{ color: "var(--muted)" }}>
        {value == null ? hint : `${label}: frame ${value + 1} · go ↺`}
      </button>
    </div>
  );
}
