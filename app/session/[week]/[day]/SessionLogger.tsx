"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import VideoLink from "@/app/components/VideoLink";
import {
  completeSession,
  deleteSession,
  saveExerciseNote,
  saveSet,
  startStrengthSession,
  updateSessionMeta,
} from "@/lib/actions";
import type { LastPerformance } from "@/lib/data";
import {
  adjustForReadiness,
  groupBySuperset,
  READINESS_INFO,
  restSeconds,
  tracksLoad,
  WARMUP_BLOCK,
  type Exercise,
  type Readiness,
  type StrengthDay,
} from "@/lib/program";

export type SetState = { weightKg: string; reps: string; rpe: string; done: boolean };

type SessionInfo = {
  id: string;
  status: "in_progress" | "completed";
  readiness: Readiness | null;
  cmjCm: string | null;
  bodyweight: string | null;
  sessionRpe: string | null;
  durationMin: number | null;
  notes: string | null;
  createdAt: string;
};

type Props = {
  week: number;
  day: StrengthDay;
  exercises: Exercise[];
  targets: Record<string, number | null>;
  plannedContacts: number;
  session: SessionInfo | null;
  defaultBodyweight: number | null;
  initialSets: Record<string, SetState>;
  initialNotes: Record<string, string>;
  lastPerf: Record<string, LastPerformance>;
};

const EMPTY: SetState = { weightKg: "", reps: "", rpe: "", done: false };
const toNum = (v: string) => {
  if (v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
/** Planned reps usable as a logged value: "6" → "6", "6/side" → "6/side", "4–6" → "4". */
const defaultReps = (reps: string) => {
  const m = reps.match(/^(\d+)(?:–\d+)?(\/(side|leg|hand))?$/);
  return m ? `${m[1]}${m[2] ?? ""}` : reps.replace(/ each position| per direction| per movement/, "");
};

export default function SessionLogger(props: Props) {
  const router = useRouter();
  const [session, setSession] = useState<SessionInfo | null>(props.session);
  const [sets, setSets] = useState<Record<string, SetState>>(props.initialSets);
  const [notes, setNotes] = useState<Record<string, string>>(props.initialNotes);
  const [extraSets, setExtraSets] = useState<Record<string, number>>({});
  const [openNotes, setOpenNotes] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [timer, setTimer] = useState<{ endsAt: number; total: number } | null>(null);

  const readiness = session?.readiness ?? null;
  const groups = useMemo(() => groupBySuperset(props.exercises), [props.exercises]);

  /** Fire-and-forget save with a pending counter; the UI never waits for the network. */
  const track = (p: Promise<unknown>) => {
    setPending((n) => n + 1);
    p.then(() => setError(null))
      .catch((e) => setError(e instanceof Error ? e.message : "Save failed"))
      .finally(() => setPending((n) => n - 1));
  };

  const setCount = (ex: Exercise) => {
    const planned = adjustForReadiness(ex, readiness).sets;
    const logged = Object.keys(sets).filter((k) => k.startsWith(`${ex.key}#`)).map((k) => Number(k.split("#")[1]));
    return Math.max(planned, ...logged, 0) + (extraSets[ex.key] ?? 0);
  };

  const persist = (ex: Exercise, n: number, s: SetState) => {
    if (!session) return;
    track(
      saveSet({
        sessionId: session.id,
        exerciseKey: ex.key,
        exerciseName: ex.name,
        setNumber: n,
        weightKg: toNum(s.weightKg),
        reps: s.reps.trim() || null,
        rpe: toNum(s.rpe),
        done: s.done,
      }),
    );
  };

  const update = (ex: Exercise, n: number, patch: Partial<SetState>, save = false) => {
    const key = `${ex.key}#${n}`;
    const next = { ...(sets[key] ?? EMPTY), ...patch };
    setSets((prev) => ({ ...prev, [key]: next }));
    if (save) persist(ex, n, next);
  };

  const placeholderWeight = (ex: Exercise, n: number) => {
    const t = props.targets[ex.key];
    if (t) return String(t);
    const prev = sets[`${ex.key}#${n - 1}`]?.weightKg;
    if (prev) return prev;
    const last = props.lastPerf[ex.name]?.sets;
    const w = last?.[Math.min(n - 1, last.length - 1)]?.weightKg;
    return w != null ? String(w) : "";
  };

  const toggleDone = (ex: Exercise, n: number) => {
    const cur = sets[`${ex.key}#${n}`] ?? EMPTY;
    if (cur.done) return update(ex, n, { done: false }, true);
    const patch: Partial<SetState> = { done: true };
    if (tracksLoad(ex) && !cur.weightKg) patch.weightKg = placeholderWeight(ex, n);
    if (ex.block !== WARMUP_BLOCK && !cur.reps) patch.reps = defaultReps(ex.reps);
    update(ex, n, patch, true);
    const secs = restSeconds(ex.rest);
    if (secs && ex.block !== WARMUP_BLOCK) setTimer({ endsAt: Date.now() + secs * 1000, total: secs });
  };

  const start = (r: Readiness, cmj: string, bw: string) => {
    track(
      startStrengthSession({ week: props.week, day: props.day, readiness: r, cmjCm: toNum(cmj), bodyweight: toNum(bw) }).then((id) => {
        setSession({
          id,
          status: "in_progress",
          readiness: r,
          cmjCm: cmj || null,
          bodyweight: bw || null,
          sessionRpe: null,
          durationMin: null,
          notes: null,
          createdAt: new Date().toISOString(),
        });
      }),
    );
  };

  // Progress counters
  const loggable = props.exercises.filter((e) => !adjustForReadiness(e, readiness).skipped);
  const totalSets = loggable.reduce((s, e) => s + adjustForReadiness(e, readiness).sets, 0);
  const doneSets = Object.values(sets).filter((s) => s.done).length;
  const contacts = props.exercises.reduce((sum, ex) => {
    if (!ex.contactsPerSet) return sum;
    return (
      sum +
      Object.entries(sets).filter(([k, s]) => k.startsWith(`${ex.key}#`) && s.done).length * ex.contactsPerSet
    );
  }, 0);

  return (
    <div className="space-y-4">
      {!session ? (
        <StartCard defaultBw={props.defaultBodyweight} onStart={start} busy={pending > 0} />
      ) : (
        <StatusBar
          session={session}
          doneSets={doneSets}
          totalSets={totalSets}
          contacts={contacts}
          plannedContacts={props.plannedContacts}
          pending={pending}
          error={error}
          onReadiness={(r) => {
            setSession({ ...session, readiness: r });
            track(updateSessionMeta(session.id, { readiness: r }));
          }}
        />
      )}

      {readiness && readiness !== "green" && (
        <div className="rounded-xl px-3 py-2 text-sm" style={{ background: `${READINESS_INFO[readiness].color}1f`, color: READINESS_INFO[readiness].color }}>
          <b>{READINESS_INFO[readiness].label} day:</b> {READINESS_INFO[readiness].rule}
        </div>
      )}

      {groups.map((g) => (
        <section key={g.group} className="card overflow-hidden">
          <div className="px-4 pt-3 pb-1 flex items-center justify-between">
            <p className="label">{g.block}</p>
            {g.items.length > 1 && g.group !== "warm-up" && <span className="chip">Superset</span>}
          </div>
          <div className="divide-y" style={{ borderColor: "var(--border)" }}>
            {g.items.map((ex) => {
              const adj = adjustForReadiness(ex, readiness);
              const target = props.targets[ex.key];
              const last = props.lastPerf[ex.name];
              const isWarmup = ex.block === WARMUP_BLOCK;
              const n = setCount(ex);
              return (
                <div key={ex.key} className="px-4 py-3 space-y-2" style={{ opacity: adj.skipped ? 0.45 : 1, borderColor: "var(--border)" }}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold leading-snug">
                        <span className="text-xs mr-1.5" style={{ color: "var(--muted)" }}>{ex.order}</span>
                        {ex.name}
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        <span className="chip" style={{ color: "var(--text)" }}>
                          {adj.sets !== ex.sets ? `${adj.sets} (${ex.setsLabel})` : ex.setsLabel} × {ex.reps}
                        </span>
                        <span className="chip">{ex.intensity}</span>
                        {target != null && (
                          <span className="chip" style={{ color: "var(--accent)" }}>
                            {target} kg · {Math.round((ex.pct ?? 0) * 1000) / 10}%
                          </span>
                        )}
                        {ex.rest && <span className="chip">⏱ {ex.rest}</span>}
                        {adj.note && <span className="chip" style={{ color: "var(--amber)" }}>{adj.note}</span>}
                      </div>
                    </div>
                    <VideoLink url={ex.video} />
                  </div>
                  {ex.notes && <p className="text-xs" style={{ color: "var(--muted)" }}>{ex.notes}</p>}
                  {last && !isWarmup && <LastLine last={last} />}

                  {session && !isWarmup && (
                    <div className="space-y-1.5 pt-1">
                      <div className="grid grid-cols-[1.5rem_1fr_1fr_4rem_2.75rem] gap-1.5 text-[10px] font-semibold uppercase" style={{ color: "var(--muted)" }}>
                        <span>#</span>
                        <span>{tracksLoad(ex) ? "kg" : ""}</span>
                        <span>Reps</span>
                        <span>RPE</span>
                        <span />
                      </div>
                      {Array.from({ length: n }, (_, i) => i + 1).map((setNo) => {
                        const s = sets[`${ex.key}#${setNo}`] ?? EMPTY;
                        return (
                          <div key={setNo} className="grid grid-cols-[1.5rem_1fr_1fr_4rem_2.75rem] gap-1.5 items-center">
                            <span className="text-sm font-semibold" style={{ color: "var(--muted)" }}>{setNo}</span>
                            {tracksLoad(ex) ? (
                              <input
                                className="input !py-2 !px-2 text-center"
                                inputMode="decimal"
                                placeholder={placeholderWeight(ex, setNo)}
                                value={s.weightKg}
                                onChange={(e) => update(ex, setNo, { weightKg: e.target.value })}
                                onBlur={() => persist(ex, setNo, sets[`${ex.key}#${setNo}`] ?? EMPTY)}
                              />
                            ) : (
                              <span />
                            )}
                            <input
                              className="input !py-2 !px-2 text-center"
                              placeholder={defaultReps(ex.reps)}
                              value={s.reps}
                              onChange={(e) => update(ex, setNo, { reps: e.target.value })}
                              onBlur={() => persist(ex, setNo, sets[`${ex.key}#${setNo}`] ?? EMPTY)}
                            />
                            <input
                              className="input !py-2 !px-1 text-center"
                              inputMode="decimal"
                              placeholder="–"
                              value={s.rpe}
                              onChange={(e) => update(ex, setNo, { rpe: e.target.value })}
                              onBlur={() => persist(ex, setNo, sets[`${ex.key}#${setNo}`] ?? EMPTY)}
                            />
                            <button
                              type="button"
                              onClick={() => toggleDone(ex, setNo)}
                              className="h-10 rounded-xl flex items-center justify-center font-bold transition-colors"
                              style={s.done ? { background: "var(--green)", color: "#052e12" } : { background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--muted)" }}
                              aria-label={s.done ? "Mark set not done" : "Mark set done"}
                            >
                              ✓
                            </button>
                          </div>
                        );
                      })}
                      <div className="flex items-center gap-3 pt-1">
                        <button type="button" className="text-xs font-semibold" style={{ color: "var(--muted)" }} onClick={() => setExtraSets((p) => ({ ...p, [ex.key]: (p[ex.key] ?? 0) + 1 }))}>
                          + Set
                        </button>
                        <button type="button" className="text-xs font-semibold" style={{ color: notes[ex.key] ? "var(--accent)" : "var(--muted)" }} onClick={() => setOpenNotes((p) => ({ ...p, [ex.key]: !p[ex.key] }))}>
                          {notes[ex.key] ? "✎ Note" : "+ Note"}
                        </button>
                      </div>
                      {(openNotes[ex.key] || notes[ex.key]) && (
                        <textarea
                          className="input text-sm"
                          rows={2}
                          placeholder="How did it feel? Technique, pain, straps…"
                          value={notes[ex.key] ?? ""}
                          onChange={(e) => setNotes((p) => ({ ...p, [ex.key]: e.target.value }))}
                          onBlur={(e) => session && track(saveExerciseNote(session.id, ex.key, e.target.value))}
                        />
                      )}
                    </div>
                  )}

                  {session && isWarmup && (
                    <button
                      type="button"
                      onClick={() => toggleDone(ex, 1)}
                      className="btn w-full !py-2 text-sm"
                      style={sets[`${ex.key}#1`]?.done ? { background: "rgba(34,197,94,0.15)", color: "var(--green)" } : { background: "var(--surface-2)", color: "var(--muted)" }}
                    >
                      {sets[`${ex.key}#1`]?.done ? "✓ Done" : `Mark done · ${ex.reps}`}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {session && (
        <FinishCard
          session={session}
          onFinish={(input) =>
            track(
              completeSession(session.id, input).then(() => {
                setSession({ ...session, status: "completed" });
                router.push("/");
              }),
            )
          }
          onDelete={() => track(deleteSession(session.id, `/session/${props.week}/${props.day}`))}
        />
      )}

      {timer && <RestTimer timer={timer} onClose={() => setTimer(null)} />}
    </div>
  );
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function StartCard({ defaultBw, onStart, busy }: { defaultBw: number | null; onStart: (r: Readiness, cmj: string, bw: string) => void; busy: boolean }) {
  const [cmj, setCmj] = useState("");
  const [bw, setBw] = useState("");
  return (
    <div className="card p-4 space-y-3">
      <div>
        <p className="font-semibold">How did the 3 nasal minutes feel?</p>
        <p className="text-xs mt-0.5" style={{ color: "var(--muted)" }}>Pick today's traffic light to start logging.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="label">CMJ (cm)</span>
          <input className="input" inputMode="decimal" placeholder="optional" value={cmj} onChange={(e) => setCmj(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="label">Bodyweight (kg)</span>
          <input className="input" inputMode="decimal" placeholder={defaultBw ? `${defaultBw} (optional)` : "optional"} value={bw} onChange={(e) => setBw(e.target.value)} />
        </label>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(READINESS_INFO) as Readiness[]).map((r) => (
          <button
            key={r}
            type="button"
            disabled={busy}
            onClick={() => onStart(r, cmj, bw)}
            className="btn flex-col !gap-0.5 !py-3"
            style={{ background: `${READINESS_INFO[r].color}22`, color: READINESS_INFO[r].color, border: `1px solid ${READINESS_INFO[r].color}55` }}
          >
            <span className="text-base">●</span>
            <span className="text-sm">{READINESS_INFO[r].label}</span>
          </button>
        ))}
      </div>
      <ul className="text-xs space-y-0.5" style={{ color: "var(--muted)" }}>
        {(Object.keys(READINESS_INFO) as Readiness[]).map((r) => (
          <li key={r}>
            <b style={{ color: READINESS_INFO[r].color }}>{READINESS_INFO[r].label}:</b> {READINESS_INFO[r].rule}
          </li>
        ))}
      </ul>
    </div>
  );
}

function StatusBar(props: {
  session: SessionInfo;
  doneSets: number;
  totalSets: number;
  contacts: number;
  plannedContacts: number;
  pending: number;
  error: string | null;
  onReadiness: (r: Readiness) => void;
}) {
  const r = props.session.readiness;
  return (
    <div className="card p-3 sticky top-2 md:top-16 z-30 space-y-2" style={{ background: "rgba(24,24,26,0.96)", backdropFilter: "blur(16px)" }}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex gap-1.5">
          {(Object.keys(READINESS_INFO) as Readiness[]).map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => props.onReadiness(x)}
              className="w-7 h-7 rounded-full border-2"
              style={{ background: r === x ? READINESS_INFO[x].color : "transparent", borderColor: READINESS_INFO[x].color }}
              aria-label={`Traffic light ${x}`}
            />
          ))}
        </div>
        <div className="text-right text-xs" style={{ color: "var(--muted)" }}>
          <p>
            <b style={{ color: "var(--text)" }}>{props.doneSets}</b>/{props.totalSets} sets · {props.contacts}/{props.plannedContacts} contacts
          </p>
          <p style={{ color: props.error ? "var(--red)" : undefined }}>
            {props.error ? `⚠ ${props.error}` : props.pending ? "Saving…" : props.session.status === "completed" ? "✓ Completed" : "Saved"}
          </p>
        </div>
      </div>
      <div className="h-1 rounded-full overflow-hidden" style={{ background: "var(--surface-2)" }}>
        <div className="h-full" style={{ width: `${Math.min(100, (props.doneSets / Math.max(1, props.totalSets)) * 100)}%`, background: "var(--accent)" }} />
      </div>
    </div>
  );
}

function LastLine({ last }: { last: LastPerformance }) {
  const top = last.sets[last.sets.length - 1];
  const summary = last.sets
    .map((s) => `${s.weightKg != null ? `${s.weightKg}×` : ""}${s.reps ?? "?"}${s.rpe != null ? `@${s.rpe}` : ""}`)
    .join(", ");
  const hint =
    top?.weightKg != null && top.rpe != null
      ? top.rpe <= 7
        ? ` → try ${top.weightKg + 2.5} kg`
        : " → repeat the load"
      : "";
  return (
    <p className="text-xs" style={{ color: "var(--muted)" }}>
      Last (W{last.week}{last.day ? ` ${last.day}` : ""}): {summary}
      <span style={{ color: "var(--accent)" }}>{hint}</span>
    </p>
  );
}

function FinishCard({
  session,
  onFinish,
  onDelete,
}: {
  session: SessionInfo;
  onFinish: (input: { sessionRpe: number | null; durationMin: number | null; notes: string | null }) => void;
  onDelete: () => void;
}) {
  const elapsed = Math.round((Date.now() - new Date(session.createdAt).getTime()) / 60000);
  const [rpe, setRpe] = useState(session.sessionRpe ?? "");
  const [duration, setDuration] = useState(session.durationMin != null ? String(session.durationMin) : elapsed > 0 && elapsed < 240 ? String(elapsed) : "");
  const [notes, setNotes] = useState(session.notes ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const done = session.status === "completed";

  return (
    <div className="card p-4 space-y-3">
      <p className="font-semibold">{done ? "Session completed ✓" : "Finish session"}</p>
      <div className="space-y-1">
        <span className="label">Session RPE</span>
        <div className="grid grid-cols-10 gap-1">
          {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setRpe(v)}
              className="h-9 rounded-lg text-sm font-semibold"
              style={Number(rpe) === Number(v) ? { background: "var(--accent)", color: "#fff" } : { background: "var(--surface-2)", color: "var(--muted)" }}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <label className="block space-y-1">
        <span className="label">Duration (min)</span>
        <input className="input" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value)} />
      </label>
      <label className="block space-y-1">
        <span className="label">Notes</span>
        <textarea className="input" rows={3} placeholder="Energy, sleep, pain, what to change…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <button
        type="button"
        className="btn btn-primary w-full"
        onClick={() => onFinish({ sessionRpe: rpe ? Number(rpe) : null, durationMin: duration ? Number(duration) : null, notes: notes || null })}
      >
        {done ? "Update" : "Finish session"}
      </button>
      <button
        type="button"
        className="w-full text-xs pt-1"
        style={{ color: confirmDelete ? "var(--red)" : "var(--muted)" }}
        onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))}
      >
        {confirmDelete ? "Tap again to delete this session and its sets" : "Delete session"}
      </button>
    </div>
  );
}

function RestTimer({ timer, onClose }: { timer: { endsAt: number; total: number }; onClose: () => void }) {
  const [now, setNow] = useState(Date.now());
  const buzzed = useRef(false);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const left = Math.max(0, Math.ceil((timer.endsAt - now) / 1000));
  useEffect(() => {
    if (left === 0 && !buzzed.current) {
      buzzed.current = true;
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [left]);
  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  return (
    <button
      type="button"
      onClick={onClose}
      className="fixed left-1/2 -translate-x-1/2 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] md:bottom-6 z-50 rounded-full px-5 py-3 font-bold shadow-2xl flex items-center gap-3"
      style={{ background: left === 0 ? "var(--green)" : "var(--accent)", color: left === 0 ? "#052e12" : "#fff" }}
    >
      <span className="tabular-nums text-lg">{left === 0 ? "Go!" : `${mm}:${ss}`}</span>
      <span className="text-xs font-semibold opacity-80">{left === 0 ? "Rest done · tap to close" : `rest ${Math.round(timer.total / 60 * 10) / 10} min · tap to stop`}</span>
    </button>
  );
}
