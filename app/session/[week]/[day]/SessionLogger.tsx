"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import VideoLink from "@/app/components/VideoLink";
import CmjVideoSheet from "@/app/components/CmjVideoSheet";
import SwapSheet, { type CatalogEntry } from "@/app/components/SwapSheet";
import { Art, CheckIcon } from "@/app/components/ui";
import { deleteStrengthSession } from "@/lib/actions";
import { confirmed, enqueue, flush, forgetSession, hasOutstanding, restore, subscribe, onAccepted, type SyncState } from "@/lib/offline-queue";
import { MAX_SETS, MAX_NOTE, newId, type Change, type Edit, type Version } from "@/lib/sync-protocol";
import {adjustedPlan,jumpContacts} from "@/lib/metrics";
import { todayISO } from "@/lib/dates";
import type { LastPerformance } from "@/lib/data";
import {
  adjustForReadiness,
  groupBySuperset,
  isWarmup as isWarmupEx,
  READINESS_INFO,
  restSeconds,
  tracksLoad,
  type Exercise,
  type Readiness,
} from "@/lib/program-model";
import { fmtOneRm, liftForName, setE1rm, type LiftConfig } from "@/lib/one-rm";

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
  programId: string;
  renderedAt: number;
  week: number;
  day: string;
  exercises: Exercise[];
  targets: Record<string, number | null>;

  session: SessionInfo | null;
  defaultBodyweight: number | null;
  initialSets: Record<string, SetState>;
  initialNotes: Record<string, string>;
  lastPerf: Record<string, LastPerformance>;
  /** 1RMs in force before this session (so its own sets don't move today's targets). */
  oneRms: Partial<Record<string, number | null>>;
  /** The program's 1RM lifts: which exercises raise which 1RM, and their units. */
  lifts: LiftConfig[];
  /** ⇄ Swap: exercise really done per planned slot key in this session. */
  initialSwaps: Record<string, string>;
  /** Program exercises to swap to (name, block, video). */
  catalog: CatalogEntry[];
  /** Earlier swaps in other sessions, newest first. */
  swapHistory: { plannedName: string; exerciseName: string }[];
};

const EMPTY: SetState = { weightKg: "", reps: "", rpe: "", done: false };
/** Column label for the load: "+kg" on weighted pull-ups, "kg/hand" on Bulgarians, else "kg". */
const loadUnit = (lifts: LiftConfig[], name: string) => liftForName(lifts, name)?.unit ?? "kg";

const toNum = (v: string) => {
  if (v.trim() === "") return null;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const setValue = (s: SetState) => ({
  weightKg: toNum(s.weightKg), reps: s.reps.trim() || null, rpe: toNum(s.rpe), done: s.done,
});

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
  const [sync, setSync] = useState<SyncState | null>(null);
  const [swaps, setSwaps] = useState<Record<string, string>>(props.initialSwaps);
  const [overrides,setOverrides]=useState<Record<string,boolean>>({});
  const [swapFor, setSwapFor] = useState<Exercise | null>(null);

  const [ready, setReady] = useState(false);
  const { programId, week, day } = props;
  const slot = { programId, week, day };

  useEffect(() => {
    let cancelled = false;
    const stop = subscribe(setSync);
    const ack = onAccepted(op => {
      if (op.type === "finish") setSession(prev => prev?.id === op.sessionId ? { ...prev, status: "completed" } : prev);
    });
    void (async () => {
      const changes = await restore(slot, props.session?.id, props.renderedAt);
      if (cancelled) return;
      let next = props.session;
      const start = changes.find(r => r.op.type === "start")?.op;
      if (!next && start?.type === "start") {
        const v = start.value;
        next = {
          id: start.sessionId, status: "in_progress", readiness: v.readiness,
          cmjCm: v.cmjCm?.toString() ?? null, bodyweight: v.bodyweight?.toString() ?? null,
          sessionRpe: null, durationMin: null, notes: null, createdAt: v.startedAt,
        };
      }
      const localSets = { ...props.initialSets };
      const localNotes = { ...props.initialNotes };
      const localSwaps = { ...props.initialSwaps };
      for (const { op, acceptedAt } of changes) {
        if (!next) break;
        switch (op.type) {
          case "readiness": next = { ...next, readiness: op.value }; break;
          case "cmjCm": next = { ...next, cmjCm: op.value?.toString() ?? null }; break;
          case "finish": {
            const v = op.value;
            next = { ...next, status: acceptedAt ? "completed" : next.status,
              sessionRpe: v.sessionRpe?.toString() ?? null, durationMin: v.durationMin, notes: v.notes };
            break;
          }
          case "set": {
            const v = op.value;
            localSets[`${op.exerciseKey}#${op.setNumber}`] = {
              weightKg: v.weightKg?.toString() ?? "", reps: v.reps ?? "", rpe: v.rpe?.toString() ?? "", done: v.done,
            };
            break;
          }
          case "note":
            localNotes[op.exerciseKey] = op.value ?? "";
            break;
          case "swap":
            if (op.value) localSwaps[op.exerciseKey] = op.value;
            else delete localSwaps[op.exerciseKey];
        }
      }
      setSession(next);
      setSets(localSets);
      setNotes(localNotes);
      setSwaps(localSwaps);
      setReady(true);
    })().catch(() => setError("Could not read local changes. Reload before editing."));
    return () => { cancelled = true; stop(); ack(); };
    // The page provides a stable key per program and session. Never reset an active edit on a router refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = (edit: Edit, base: Version, sessionId = session?.id) => {
    if (!sessionId) return;
    track(enqueue({ ...slot, ...edit, base, sessionId, id: newId() }));
  };
  const [timer, setTimer] = useState<{ endsAt: number; total: number } | null>(null);
  const [cmjVideo, setCmjVideo] = useState(false);

  const readiness = session?.readiness ?? null;
  const groups = useMemo(() => groupBySuperset(props.exercises), [props.exercises]);

  // ⇄ Swap: the slot keeps the plan's sets × reps × RPE; everything else follows the exercise really done.
  const catalogByName = useMemo(() => new Map(props.catalog.map((c) => [c.name, c])), [props.catalog]);
  const realName = (ex: Exercise) => swaps[ex.key] ?? ex.name;
  /** The % target only survives a swap to an exercise on the same 1RM (snatch complex → hang power snatch). */
  const targetFor = (ex: Exercise) => {
    if (adjustForReadiness(ex,readiness).skipped || (readiness==="red" && ex.type==="Weightlifting")) return null;
    const t = props.targets[ex.key];
    const real = swaps[ex.key];
    if (t == null || !real) return t ?? null;
    return ex.ref && liftForName(props.lifts, real)?.key === ex.ref ? t : null;
  };
  const loadsFor = (ex: Exercise) => (swaps[ex.key] ? true : tracksLoad(ex));
  const videoFor = (ex: Exercise) => (swaps[ex.key] ? catalogByName.get(swaps[ex.key])?.video ?? null : ex.video);
  const yourSwaps = useMemo(() => [...new Set(props.swapHistory.map((h) => h.exerciseName))], [props.swapHistory]);
  /** What this planned exercise was swapped for last time (to offer it again). */
  const lastSwapOf = (ex: Exercise) => props.swapHistory.find((h) => h.plannedName === ex.name)?.exerciseName ?? null;
  const applySwap = (ex: Exercise, name: string | null) => {
    const real = name && name !== ex.name ? name : null;
    setSwaps((prev) => {
      const next = { ...prev };
      if (real) next[ex.key] = real;
      else delete next[ex.key];
      return next;
    });
    save({ type: "swap", exerciseKey: ex.key, value: real }, swaps[ex.key] ?? null);
  };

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
    return Math.max(planned, ...logged, extraSets[ex.key] ?? 0);
  };

  const update = (ex: Exercise, n: number, patch: Partial<SetState>) => {
    const key = `${ex.key}#${n}`;
    const old = sets[key];
    const next = { ...(old ?? EMPTY), ...patch };
    setSets((prev) => ({ ...prev, [key]: next }));
    save({ type: "set", exerciseKey: ex.key, setNumber: n, value: setValue(next) }, old ? setValue(old) : null);
  };

  const placeholderWeight = (ex: Exercise, n: number) => {
    if (readiness==="red" && (ex.type==="Weightlifting" || adjustForReadiness(ex,readiness).skipped)) return "";
    const t = targetFor(ex);
    if (t) return String(t);
    const prev = sets[`${ex.key}#${n - 1}`]?.weightKg;
    if (prev) return prev;
    const last = props.lastPerf[realName(ex)]?.sets;
    const w = last?.[Math.min(n - 1, last.length - 1)]?.weightKg;
    return w != null ? String(w) : "";
  };

  /** Best 1RM estimate from this exercise's done sets, when it beats the 1RM in force. */
  const newOneRm = (ex: Exercise) => {
    const lift = liftForName(props.lifts, realName(ex));
    if (!lift) return null;
    const key = lift.key;
    const bodyweight = toNum(session?.bodyweight ?? "") ?? props.defaultBodyweight;
    let best: number | null = null;
    for (let n = 1; n <= setCount(ex); n++) {
      const st = sets[`${ex.key}#${n}`];
      if (!st?.done) continue;
      const est = setE1rm(lift, { weightKg: toNum(st.weightKg), reps: st.reps, rpe: toNum(st.rpe) }, bodyweight);
      if (est != null && (best == null || est > best)) best = est;
    }
    if (best == null) return null;
    const value = Math.floor(best * 2) / 2;
    const was = props.oneRms[key] ?? null;
    return was == null || value > was ? { lift, value, was } : null;
  };

  const toggleDone = (ex: Exercise, n: number) => {
    const cur = sets[`${ex.key}#${n}`] ?? EMPTY;
    if (cur.done) return update(ex, n, { done: false });
    const patch: Partial<SetState> = { done: true };
    if (loadsFor(ex) && !cur.weightKg) patch.weightKg = placeholderWeight(ex, n);
    if (!isWarmupEx(ex) && !cur.reps) patch.reps = defaultReps(ex.reps);
    update(ex, n, patch);
    const secs = restSeconds(ex.rest);
    if (secs && !isWarmupEx(ex)) setTimer({ endsAt: Date.now() + secs * 1000, total: secs });
  };

  const start = (r: Readiness, cmj: string, bw: string) => {
    // The phone picks the session id so a session can start without signal.
    const id = newId();
    const startedAt = new Date().toISOString();
    setSession({
      id,
      status: "in_progress",
      readiness: r,
      cmjCm: cmj || null,
      bodyweight: bw || null,
      sessionRpe: null,
      durationMin: null,
      notes: null,
      createdAt: startedAt,
    });
    save({ type: "start", value: {
      date: todayISO(), startedAt, readiness: r, cmjCm: toNum(cmj), bodyweight: toNum(bw),
    } }, null, id);
  };

  const localChanges = sync?.waiting.filter(r => r.op.sessionId === session?.id) ?? [];
  const sessionSync = sync && { ...sync, issues: localChanges.filter(r => r.issue),
    pending: localChanges.filter(r => !r.issue).length };

  if (!ready) return <p role="status">{error ?? "Loading saved changes…"}</p>;

  // Progress counters
  const {sets:totalSets,contacts:plannedContacts}=adjustedPlan(props.exercises,readiness);
  const doneSets = Object.values(sets).filter((s) => s.done).length;
  const contacts = props.exercises.reduce((sum, ex) => {
    const planned = swaps[ex.key] ? catalogByName.get(realName(ex))?.contactsPerSet ?? 0 : ex.contactsPerSet;
    return sum+Object.entries(sets).reduce((n,[key,value])=>key.startsWith(`${ex.key}#`)
      ? n+jumpContacts(value.done,value.reps,planned) : n,0);
  },0);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] items-start [&>*]:min-w-0">
      <div className="space-y-5 min-w-0 order-2 lg:order-1">
        {readiness && readiness !== "green" && (
          <div className="animate-pop rounded-2xl px-4 py-3 text-sm font-semibold flex items-center gap-3 border-2" style={{ borderColor: READINESS_INFO[readiness].color, background: `${READINESS_INFO[readiness].color}14` }}>
            <span className="w-3 h-3 rounded-full shrink-0" style={{ background: READINESS_INFO[readiness].color }} />
            <span><b>{READINESS_INFO[readiness].label} day:</b> {READINESS_INFO[readiness].rule}</span>
          </div>
        )}

        <div className="space-y-5 stagger">
          {groups.map((g) => (
            <section key={g.group} className="card overflow-hidden">
              <div className="px-5 pt-4 pb-1 flex items-center justify-between gap-2">
                <p className="text-lg font-extrabold tracking-tight">{g.block}</p>
                {g.items.length > 1 && g.group !== "warm-up" && <span className="badge-new">Superset</span>}
              </div>
              <div>
                {g.items.map((ex, idx) => {
                  const adj = adjustForReadiness(ex, readiness);
                  const locked = adj.skipped && !overrides[ex.key];
                  const target = targetFor(ex);
                  const swapped = swaps[ex.key] ?? null;
                  const last = props.lastPerf[realName(ex)];
                  const again = !locked && !swapped && session ? lastSwapOf(ex) : null;
                  const isWarmup = isWarmupEx(ex);
                  const n = setCount(ex);
                  return (
                    <div key={ex.key} className={`px-5 py-4 space-y-2.5 ${idx > 0 ? "border-t" : ""}`} style={{ borderColor: "var(--border)" }}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-[1.05rem] leading-snug">
                            <span className="inline-flex items-center justify-center min-w-7 h-6 px-1.5 mr-2 rounded-md text-xs font-extrabold align-[2px]" style={{ background: "var(--surface-2)" }}>{ex.order}</span>
                            {realName(ex)}
                          </p>
                          {swapped && (
                            <p className="text-xs mt-1 font-semibold" style={{ color: "var(--muted)" }}>
                              <span className="badge-black !text-[11px] !px-2 !py-0.5 mr-1.5">⇄ Swapped</span>
                              instead of <span className="line-through">{ex.name}</span>
                            </p>
                          )}
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            <span className="chip" style={{ background: "var(--ink)", color: "#fff" }}>
                              {adj.sets !== ex.sets ? `${adj.sets} (${ex.setsLabel})` : ex.setsLabel} × {ex.reps}
                            </span>
                            <span className="chip chip-wrap">{ex.intensity}</span>
                            {target != null && (
                              <span className="chip" style={{ background: "var(--yellow)", color: "var(--ink)" }}>
                                {target} kg · {Math.round((ex.pct ?? 0) * 1000) / 10}%
                              </span>
                            )}
                            {ex.rest && <span className="chip chip-wrap">⏱ {ex.rest}</span>}
                            {adj.note && <span className="chip" style={{ color: "var(--amber)", background: "#fdf0d9" }}>{adj.note}</span>}
                          </div>
                        </div>
                        <VideoLink url={videoFor(ex)} />
                      </div>
                      {ex.notes && !swapped && <p className="text-sm" style={{ color: "var(--muted)" }}>{ex.notes}</p>}
                      {again && (
                        <div className="flex flex-wrap items-center gap-2 text-xs rounded-xl px-3 py-2" style={{ background: "var(--surface-2)" }}>
                          <span>
                            Last time you did <b>{again}</b> instead.
                          </span>
                          <button type="button" className="pill !py-1 !px-3 text-xs min-h-8" onClick={() => applySwap(ex, again)}>
                            ⇄ Swap again
                          </button>
                        </div>
                      )}
                      {last && !isWarmup && <LastLine last={last} />}

                      {session && locked && <button type="button" className="pill" onClick={()=>setOverrides(p=>({...p,[ex.key]:true}))}>
                        Log anyway · {Object.entries(sets).filter(([k,v])=>k.startsWith(`${ex.key}#`) && v.done).length} done
                      </button>}
                      {session && !isWarmup && !locked && (
                        <div className="space-y-1.5 pt-1">
                          <div className="grid grid-cols-[1.75rem_1fr_1fr_4rem_2.75rem] gap-2 text-[11px] font-bold" style={{ color: "var(--muted)" }}>
                            <span>Set</span>
                            <span className="text-center">{loadsFor(ex) ? loadUnit(props.lifts, realName(ex)) : ""}</span>
                            <span className="text-center">Reps</span>
                            <span className="text-center">RPE</span>
                            <span />
                          </div>
                          {Array.from({ length: n }, (_, i) => i + 1).map((setNo) => {
                            const s = sets[`${ex.key}#${setNo}`] ?? EMPTY;
                            return (
                              <div key={setNo} className="grid grid-cols-[1.75rem_1fr_1fr_4rem_2.75rem] gap-2 items-center rounded-2xl transition-colors" style={s.done ? { background: "var(--yellow-soft)" } : undefined}>
                                <span className="text-sm font-extrabold text-center">{setNo}</span>
                                {loadsFor(ex) ? (
                                  <input
                                    className="input !py-2 !px-2 text-center"
                                    inputMode="decimal"
                                    aria-label={`${realName(ex)}, set ${setNo}, weight`}
                                    placeholder={placeholderWeight(ex, setNo)}
                                    value={s.weightKg}
                                    onChange={(e) => update(ex, setNo, { weightKg: e.target.value })}
                                  />
                                ) : (
                                  <span />
                                )}
                                <input
                                  className="input !py-2 !px-2 text-center"
                                  aria-label={`${realName(ex)}, set ${setNo}, reps`}
                                  maxLength={40}
                                  placeholder={defaultReps(ex.reps)}
                                  value={s.reps}
                                  onChange={(e) => update(ex, setNo, { reps: e.target.value })}
                                />
                                <input
                                  className="input !py-2 !px-1 text-center"
                                  inputMode="decimal"
                                  placeholder="–"
                                  aria-label={`${realName(ex)}, set ${setNo}, RPE`}
                                  value={s.rpe}
                                  onChange={(e) => update(ex, setNo, { rpe: e.target.value })}
                                />
                                <button
                                  type="button"
                                  onClick={() => toggleDone(ex, setNo)}
                                  className="h-10 w-10 justify-self-end rounded-full flex items-center justify-center border-2 transition-all active:scale-90"
                                  style={s.done ? { background: "var(--ink)", borderColor: "var(--ink)", color: "var(--yellow)" } : { borderColor: "var(--ink)", color: "transparent" }}
                                  aria-label={s.done ? "Mark set not done" : "Mark set done"}
                                >
                                  <span key={String(s.done)} className={s.done ? "animate-check" : ""}>
                                    <CheckIcon size={16} />
                                  </span>
                                </button>
                              </div>
                            );
                          })}
                          {(() => {
                            const up = newOneRm(ex);
                            return up ? (
                              <p className="text-xs font-bold rounded-xl px-3 py-2 mt-1" style={{ background: "#e3f5ec", color: "#0b7a4f" }}>
                                ↑ New {up.lift.short} 1RM: {fmtOneRm(up.lift.unit, up.value)}
                                {up.was != null ? ` (was ${fmtOneRm(up.lift.unit, up.was)})` : ""} · next sessions&apos; loads use it
                              </p>
                            ) : null;
                          })()}
                          <div className="flex items-center gap-2 pt-2">
                            <button type="button" className="pill !py-1.5 !px-3.5 text-xs min-h-9" disabled={n >= MAX_SETS} onClick={() => setExtraSets((p) => ({ ...p, [ex.key]: n + 1 }))}>
                              + Set
                            </button>
                            <button type="button" className="pill !py-1.5 !px-3.5 text-xs min-h-9" data-active={Boolean(notes[ex.key])} onClick={() => setOpenNotes((p) => ({ ...p, [ex.key]: !p[ex.key] }))}>
                              {notes[ex.key] ? "✎ Note" : "+ Note"}
                            </button>
                            <button type="button" className="pill !py-1.5 !px-3.5 text-xs min-h-9" data-active={Boolean(swapped)} onClick={() => setSwapFor(ex)}>
                              ⇄ {swapped ? "Swapped" : "Swap"}
                            </button>
                          </div>
                          {(openNotes[ex.key] || notes[ex.key]) && (
                            <textarea
                              className="input text-sm animate-pop"
                              rows={2}
                              placeholder="How did it feel? Technique, pain, straps…"
                              value={notes[ex.key] ?? ""}
                              aria-invalid={(notes[ex.key]?.length ?? 0) > MAX_NOTE}
                              onChange={(e) => {
                                const text = e.target.value;
                                setNotes((p) => ({ ...p, [ex.key]: text }));
                                save({ type: "note", exerciseKey: ex.key, value: text.trim() || null }, notes[ex.key]?.trim() || null);
                              }}
                            />
                          )}
                        </div>
                      )}

                      {session && isWarmup && (
                        <button
                          type="button"
                          onClick={() => toggleDone(ex, 1)}
                          className={`btn btn-sm w-full ${sets[`${ex.key}#1`]?.done ? "btn-primary" : "btn-outline"}`}
                        >
                          {sets[`${ex.key}#1`]?.done ? (
                            <>
                              <span className="animate-check" style={{ color: "var(--yellow)" }}><CheckIcon /></span> Done
                            </>
                          ) : (
                            `Mark done · ${ex.reps}`
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>

      <aside className="space-y-5 order-1 lg:order-2 lg:sticky lg:top-8 contents lg:block">
        {!session ? (
          <StartCard defaultBw={props.defaultBodyweight} onStart={start} busy={false} />
        ) : (
          <StatusBar
            session={session}
            doneSets={doneSets}
            totalSets={totalSets}
            contacts={contacts}
            plannedContacts={plannedContacts}
            pending={pending}
            error={error}
            sync={sessionSync}
            onReadiness={(r) => {
              setOverrides({});
              setSession({ ...session, readiness: r });
              save({ type: "readiness", value: r }, session.readiness);
            }}
            onCmj={() => setCmjVideo(true)}
          />
        )}
        {session && (
          <div className="order-3 lg:order-none">
            {error && <p className="text-sm font-bold mb-2" role="alert">{error}</p>}
            {localChanges.some(r => r.op.type === "finish" && !r.issue) &&
              <p className="text-sm font-bold mb-2">Finish saved on this device. Waiting for server confirmation.</p>}
            <FinishCard
              session={session}
              onFinish={async (input) => {
                const base = session.status === "completed" ? {
                  sessionRpe: toNum(session.sessionRpe ?? ""), durationMin: session.durationMin, notes: session.notes,
                } : null;
                const op: Change = { ...slot, type: "finish", id: newId(), sessionId: session.id, base,
                  completedAt: new Date().toISOString(), value: { ...input, notes: input.notes?.trim() || null } };
                setSession({ ...session, sessionRpe: input.sessionRpe?.toString() ?? null, durationMin: input.durationMin, notes: op.value.notes });
                await enqueue(op);
                await flush();
                if (await confirmed(op)) router.push("/");
              }}
              onDelete={async () => {
                if (!navigator.onLine) return setError("Delete needs signal");
                await flush();
                if (await hasOutstanding(session.id)) return setError("Resolve unsaved changes first");
                track((async () => {
                  const deleted = await deleteStrengthSession(session.id, slot, {
                    readiness: session.readiness, bodyweight: toNum(session.bodyweight ?? ""), cmjCm: toNum(session.cmjCm ?? ""),
                    finish: session.status === "completed" ? {
                      sessionRpe: toNum(session.sessionRpe ?? ""), durationMin: session.durationMin, notes: session.notes,
                    } : null,
                    sets: Object.fromEntries(Object.entries(sets).map(([key, value]) => [key, setValue(value)])),
                    notes: Object.fromEntries(Object.entries(notes).map(([key, note]) => [key, note.trim()]).filter(([, note]) => note)),
                    swaps,
                  });
                  if (!deleted) throw new Error("Session changed on another device. Reload before deleting.");
                  await forgetSession(session.id);
                  window.location.reload();
                })());
              }}
            />
          </div>
        )}
      </aside>

      {timer && <RestTimer timer={timer} onClose={() => setTimer(null)} />}
      {swapFor && (
        <SwapSheet
          planned={swapFor.name}
          plannedBlock={swapFor.block}
          current={swaps[swapFor.key] ?? null}
          catalog={props.catalog}
          yourSwaps={yourSwaps}
          onClose={() => setSwapFor(null)}
          onPick={(name) => {
            applySwap(swapFor, name);
            setSwapFor(null);
          }}
        />
      )}
      {cmjVideo && session && (
        <CmjVideoSheet
          current={session.cmjCm}
          onClose={() => setCmjVideo(false)}
          onUse={(cm) => {
            setSession({ ...session, cmjCm: String(cm) });
            save({ type: "cmjCm", value: cm }, toNum(session.cmjCm ?? ""));
            setCmjVideo(false);
          }}
        />
      )}
    </div>
  );
}

// ─── Pieces ───────────────────────────────────────────────────────────────────

function StartCard({ defaultBw, onStart, busy }: { defaultBw: number | null; onStart: (r: Readiness, cmj: string, bw: string) => void; busy: boolean }) {
  const [cmj, setCmj] = useState("");
  const [bw, setBw] = useState("");
  const [cmjVideo, setCmjVideo] = useState(false);
  return (
    <div className="card card-featured p-5 space-y-4 relative overflow-hidden">
      <Art name="kettlebell" className="absolute right-3 top-3 w-16 pointer-events-none" />
      <div className="pr-16">
        <span className="badge-yellow">Step 1</span>
        <p className="text-xl font-extrabold tracking-tight mt-2 leading-tight">How did the 3 nasal minutes feel?</p>
        <p className="text-sm mt-1" style={{ color: "var(--muted)" }}>Pick today's traffic light to start logging.</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label className="label" htmlFor="cmj-input">CMJ (cm)</label>
          <div className="flex gap-1.5">
            <input id="cmj-input" className="input min-w-0" inputMode="decimal" placeholder="optional" value={cmj} onChange={(e) => setCmj(e.target.value)} />
            <button type="button" onClick={() => setCmjVideo(true)} className="btn btn-outline !px-0 w-11 shrink-0" aria-label="Measure CMJ from a video">
              📹
            </button>
          </div>
        </div>
        <label className="space-y-1">
          <span className="label">Bodyweight (kg)</span>
          <input className="input" inputMode="decimal" placeholder={defaultBw ? `${defaultBw}` : "optional"} value={bw} onChange={(e) => setBw(e.target.value)} />
        </label>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {(Object.keys(READINESS_INFO) as Readiness[]).map((r) => (
          <button
            key={r}
            type="button"
            disabled={busy}
            onClick={() => onStart(r, cmj, bw)}
            className="btn flex-col !gap-1.5 !py-3 !rounded-2xl border-2 hover:!bg-[var(--ink)] hover:!text-white"
            style={{ borderColor: "var(--ink)", color: "var(--ink)" }}
          >
            <span className="w-5 h-5 rounded-full border-2 border-[var(--ink)]" style={{ background: READINESS_INFO[r].color }} />
            <span className="text-sm">{READINESS_INFO[r].label}</span>
          </button>
        ))}
      </div>
      {cmjVideo && (
        <CmjVideoSheet
          current={cmj || null}
          onClose={() => setCmjVideo(false)}
          onUse={(cm) => {
            setCmj(String(cm));
            setCmjVideo(false);
          }}
        />
      )}
      <ul className="text-xs space-y-1" style={{ color: "var(--muted)" }}>
        {(Object.keys(READINESS_INFO) as Readiness[]).map((r) => (
          <li key={r} className="flex gap-1.5">
            <span className="w-2 h-2 rounded-full mt-1 shrink-0" style={{ background: READINESS_INFO[r].color }} />
            <span><b style={{ color: "var(--ink)" }}>{READINESS_INFO[r].label}:</b> {READINESS_INFO[r].rule}</span>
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
  sync: SyncState | null;
  onReadiness: (r: Readiness) => void;
  onCmj: () => void;
}) {
  const r = props.session.readiness;
  const pct = Math.min(100, (props.doneSets / Math.max(1, props.totalSets)) * 100);
  return (
    <div
      className="sticky lg:static z-30 rounded-[1.25rem] px-3 pt-2.5 pb-3 space-y-2 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.6)]"
      // Just under the top bar, whose height grows with the notch / Dynamic Island when opened from the Home Screen.
      style={{ top: "calc(max(0.7rem, env(safe-area-inset-top)) + 3.4rem)", background: "var(--sidebar)", color: "#fff" }}
    >
      <div className="flex items-center gap-2">
        <div className="flex gap-1 rounded-full p-1 shrink-0" style={{ background: "rgba(255,255,255,0.08)" }}>
          {(Object.keys(READINESS_INFO) as Readiness[]).map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => props.onReadiness(x)}
              className="w-8 h-8 rounded-full border-2 transition-transform active:scale-90"
              style={{ background: r === x ? READINESS_INFO[x].color : "transparent", borderColor: READINESS_INFO[x].color, transform: r === x ? "scale(1.06)" : undefined }}
              aria-label={`Traffic light ${x}`}
              aria-pressed={r === x}
            />
          ))}
        </div>
        <p className="flex-1 min-w-0 text-center leading-none">
          <span className="text-2xl font-extrabold tabular-nums">{props.doneSets}</span>
          <span className="text-xs font-bold opacity-60">/{props.totalSets} sets</span>
          <span className="block text-[11px] font-bold opacity-60 tabular-nums mt-1">
            {props.contacts}/{props.plannedContacts} contacts
          </span>
        </p>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <button
            type="button"
            onClick={props.onCmj}
            className="text-[11px] font-bold rounded-full px-2.5 py-1 tabular-nums whitespace-nowrap"
            style={{ background: "rgba(255,255,255,0.12)" }}
            aria-label={props.session.cmjCm ? `CMJ ${props.session.cmjCm} cm, measure again` : "Add CMJ"}
          >
            📹 {props.session.cmjCm ? `${props.session.cmjCm} cm` : "CMJ"}
          </button>
          <span
            className="text-[11px] font-bold rounded-full px-2.5 py-1 truncate max-w-[7.5rem]"
            style={
              props.error || props.sync?.needsLogin || props.sync?.issues.length || props.sync?.volatile
                ? { background: "var(--red)" }
                : props.sync?.pending && props.sync.offline
                  ? { background: "var(--amber)", color: "var(--ink)" }
                  : props.session.status === "completed" && !props.sync?.pending
                    ? { background: "var(--yellow)", color: "var(--ink)" }
                    : { background: "rgba(255,255,255,0.12)" }
            }
            role="status"
          >
            {statusLabel(props)}
          </span>
        </div>
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.12)" }}>
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%`, backgroundColor: "var(--yellow)" }} />
      </div>
    </div>
  );
}

function statusLabel(p: { error: string | null; pending: number; sync: SyncState | null; session: SessionInfo }) {
  if (p.error) return `⚠ ${p.error}`;
  const q = p.sync;
  if (q?.needsLogin) return "⚠ Log in to sync";
  if (q?.issues.length) return `⚠ ${q.issues.length} not saved`;
  if (q?.volatile && q.pending) return "⚠ Memory only";
  if (q?.pending) return q.offline ? `Offline · ${q.pending} to sync` : "Saving…";
  if (p.pending) return "Saving…";
  return p.session.status === "completed" ? "✓ Completed" : "✓ Saved";
}

function LastLine({ last }: { last: LastPerformance }) {
  const top = last.sets[last.sets.length - 1];
  const summary = last.sets
    .map((s) => `${s.weightKg != null ? `${s.weightKg}×` : ""}${s.reps ?? "?"}${s.rpe != null ? `@${s.rpe}` : ""}`)
    .join(", ");
  const hint =
    top?.weightKg != null && top.rpe != null
      ? top.rpe <= 7
        ? `try ${top.weightKg + 2.5} kg`
        : "repeat the load"
      : "";
  return (
    <p className="text-xs flex flex-wrap items-center gap-1.5" style={{ color: "var(--muted)" }}>
      <span className="font-bold" style={{ color: "var(--ink)" }}>Last W{last.week}{last.day ? ` ${last.day}` : ""}:</span> {summary}
      {hint && <span className="badge-yellow !text-[11px]">→ {hint}</span>}
    </p>
  );
}

function FinishCard({
  session,
  onFinish,
  onDelete,
}: {
  session: SessionInfo;
  onFinish: (input: { sessionRpe: number | null; durationMin: number | null; notes: string | null }) => Promise<void>;
  onDelete: () => void;
}) {
  const done = session.status === "completed";
  // Minutes since the session started (traffic light), kept live until you finish; blank past 4 h (left open).
  const elapsedNow = () => {
    const m = Math.round((Date.now() - new Date(session.createdAt).getTime()) / 60000);
    return m > 0 && m < 240 ? String(m) : "";
  };
  const [rpe, setRpe] = useState(session.sessionRpe ?? "");
  const [duration, setDuration] = useState(session.durationMin != null ? String(session.durationMin) : done ? "" : elapsedNow());
  const [durationEdited, setDurationEdited] = useState(session.durationMin != null);
  useEffect(() => {
    if (done || durationEdited) return;
    const id = setInterval(() => setDuration(elapsedNow()), 30_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, durationEdited]);
  const [notes, setNotes] = useState(session.notes ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div className="card p-5 space-y-4">
      <p className="text-xl font-extrabold tracking-tight">{done ? "Session completed ✓" : "Finish session"}</p>
      <div className="space-y-1">
        <span className="label">Session RPE</span>
        <div className="grid grid-cols-5 gap-1.5">
          {Array.from({ length: 10 }, (_, i) => String(i + 1)).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setRpe(v)}
              className="h-10 rounded-full text-sm font-extrabold border-2 transition-all active:scale-90"
              style={Number(rpe) === Number(v) ? { background: "var(--yellow)", borderColor: "var(--ink)", color: "var(--ink)" } : { borderColor: "var(--border)", color: "var(--ink)" }}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      <label className="block space-y-1">
        <span className="label">Duration (min)</span>
        <input
          className="input"
          inputMode="numeric"
          value={duration}
          onChange={(e) => {
            setDuration(e.target.value);
            setDurationEdited(true);
          }}
        />
        {!done && !durationEdited && duration && <span className="text-xs" style={{ color: "var(--muted)" }}>Running clock since you picked the traffic light</span>}
      </label>
      <label className="block space-y-1">
        <span className="label">Notes</span>
        <textarea aria-invalid={notes.length > MAX_NOTE} className="input" rows={3} placeholder="Energy, sleep, pain, what to change…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      {notes.length > MAX_NOTE && <p role="alert">Shorten the note to 2,000 characters before finishing.</p>}
      <button
        type="button"
        className="btn btn-yellow w-full text-lg"
        disabled={submitting}
        onClick={async () => {
          const minutes = !done && !durationEdited ? elapsedNow() : duration;
          setSubmitting(true);
          try {
            await onFinish({ sessionRpe: rpe ? Number(rpe) : null, durationMin: minutes ? Number(minutes) : null, notes: notes || null });
          } finally {
            setSubmitting(false);
          }
        }}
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

const restLabel = (sec: number) =>
  sec < 60 ? `${sec} s` : sec % 60 === 0 ? `${sec / 60} min` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")} min`;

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
      className="animate-pop fixed left-1/2 -translate-x-1/2 bottom-[calc(6.5rem+env(safe-area-inset-bottom))] lg:bottom-8 lg:left-[calc(50%+124px)] z-50 rounded-full pl-2 pr-5 py-2 font-bold shadow-2xl flex items-center gap-3"
      style={{ background: left === 0 ? "var(--yellow)" : "var(--ink)", color: left === 0 ? "var(--ink)" : "#fff" }}
    >
      <span className="relative w-11 h-11 rounded-full flex items-center justify-center" style={{ background: `conic-gradient(var(--yellow) ${(1 - left / timer.total) * 360}deg, rgba(255,255,255,0.15) 0)` }}>
        <span className="absolute inset-1 rounded-full" style={{ background: left === 0 ? "var(--yellow)" : "var(--ink)" }} />
        <span className="relative text-[10px]">⏱</span>
      </span>
      <span className="tabular-nums text-2xl font-extrabold">{left === 0 ? "Go!" : `${mm}:${ss}`}</span>
      <span className="text-xs font-semibold opacity-80">{left === 0 ? "Rest done · tap to close" : `rest ${restLabel(timer.total)} · tap to stop`}</span>
    </button>
  );
}
