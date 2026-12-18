// Turns a .fit file (Zepp export from an Amazfit watch or Helio Strap) into one standard workout record.
import { Decoder, Stream } from "@garmin/fitsdk";

export type StandardWorkout = {
  externalId: string; // stable per workout: re-importing the same file updates instead of duplicating
  device: string | null;
  sport: string | null;
  startedAt: Date;
  endedAt: Date;
  durationSec: number;
  avgHr: number | null;
  maxHr: number | null;
  minHr: number | null;
  calories: number | null;
  trainingEffect: number | null;
  anaerobicEffect: number | null;
  trainingLoad: number | null;
  /** Seconds below Z1 and in Z1–Z5 (50–60–70–80–90–100 % of max HR). */
  zones: number[];
  /** Edwards TRIMP: minutes in each zone × zone number. */
  trimp: number;
  /** [seconds from start, average bpm] every 10 s, for charts. */
  series: [number, number][];
};

export class FitImportError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
export const MAX_FIT_BYTES = 4 * 1024 * 1024;
export function hrZone(bpm: number, max: number) {
  return [50, 60, 70, 80, 90].filter(limit => bpm * 100 >= limit * max).length;
}

type Rec = { timestamp?: Date; heartRate?: number };

export function parseFit(bytes: Uint8Array, maxHrSetting: number | null): StandardWorkout {
  if (!bytes.length || bytes.length > MAX_FIT_BYTES) throw new FitImportError("Choose a non-empty FIT file up to 4 MB.");
  try { return decodeFit(bytes, maxHrSetting); }
  catch (e) {
    if (e instanceof FitImportError) throw e;
    throw new FitImportError("Invalid FIT file. Export the activity again.");
  }
}

function decodeFit(bytes:Uint8Array,maxHrSetting:number|null): StandardWorkout {
  const stream = Stream.fromByteArray(Array.from(bytes));
  const decoder = new Decoder(stream);
  if (!decoder.isFIT()) throw new FitImportError("That isn't a .fit file. Export the workout from Zepp as FIT.");
  const { messages, errors } = decoder.read({ convertDateTimesToDates: true, mergeHeartRates: true });
  if (errors.length) throw new FitImportError(`The .fit file is damaged: ${String(errors[0])}`);

  const session = messages.sessionMesgs?.[0] as Record<string, unknown> | undefined;
  const records = ((messages.recordMesgs ?? []) as Rec[]).filter((r) => r.timestamp instanceof Date && Number.isFinite(+r.timestamp)).sort((a,b) => +a.timestamp! - +b.timestamp!);
  const startedAt = (session?.startTime as Date | undefined) ?? records[0]?.timestamp;
  if (!(startedAt instanceof Date) || !Number.isFinite(+startedAt)) throw new FitImportError("The .fit file has no start time.");

  const elapsed = Number(session?.totalElapsedTime ?? 0);
  const last = records.at(-1)?.timestamp;
  const durationSec = Math.round(elapsed || (last ? (last.getTime() - startedAt.getTime()) / 1000 : 0));
  if (!Number.isFinite(durationSec) || durationSec <= 0) throw new FitImportError("The .fit file has no duration.");

  const hrRecs = records.filter((r) => typeof r.heartRate === "number" && r.heartRate > 0);
  const hrs = hrRecs.map((r) => r.heartRate as number);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

  const avgHr = num(session?.avgHeartRate) ?? (hrs.length ? Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length) : null);
  const maxHr = num(session?.maxHeartRate) ?? (hrs.length ? hrs.reduce((a,b)=>Math.max(a,b)) : null);
  const minHr = num(session?.minHeartRate) ?? (hrs.length ? hrs.reduce((a,b)=>Math.min(a,b)) : null);

  // Time in zones; each sample counts until the next one (gaps capped at 5 s).
  const zoneMax = (maxHrSetting && maxHrSetting > 0 ? maxHrSetting : maxHr) || 190;
  const zones = [0, 0, 0, 0, 0, 0];
  hrRecs.forEach((r, i) => {
    const next = hrRecs[i + 1]?.timestamp;
    const dt = next ? Math.min(5, (next.getTime() - r.timestamp!.getTime()) / 1000) : 1;
    const z = hrZone(r.heartRate as number, zoneMax);
    zones[z] += dt;
  });
  const trimp = Math.round(zones.reduce((sum, sec, z) => sum + (sec / 60) * z, 0));

  // 10-second averages for a light chart
  const buckets = new Map<number, number[]>();
  for (const r of hrRecs) {
    const t = Math.floor((r.timestamp!.getTime() - startedAt.getTime()) / 10000) * 10;
    (buckets.get(t) ?? buckets.set(t, []).get(t)!).push(r.heartRate as number);
  }
  const series = [...buckets.entries()].map(([t, v]) => [t, Math.round(v.reduce((a, b) => a + b, 0) / v.length)] as [number, number]);

  const fileId = messages.fileIdMesgs?.[0] as Record<string, unknown> | undefined;
  const device = (fileId?.productName as string | undefined) ?? (fileId?.manufacturer as string | undefined) ?? null;
  const manufacturer = String(fileId?.manufacturer ?? "unknown");
  const sport = [session?.sport, session?.subSport].filter(Boolean).join("/") || null;

  return {
    externalId: `fit:${manufacturer}:${startedAt.toISOString()}`,
    device,
    sport,
    startedAt,
    endedAt: new Date(startedAt.getTime() + durationSec * 1000),
    durationSec,
    avgHr,
    maxHr,
    minHr,
    calories: num(session?.totalCalories),
    trainingEffect: num(session?.totalTrainingEffect),
    anaerobicEffect: num(session?.totalAnaerobicTrainingEffect),
    trainingLoad: num(session?.trainingLoadPeak),
    zones: zones.map((s) => Math.round(s)),
    trimp,
    series,
  };
}

/** Minutes in Z4 + Z5 (≥ 80 % of max HR). */
export const hardMinutes = (zones: number[] | null | undefined) => (zones ? Math.round(((zones[4] ?? 0) + (zones[5] ?? 0)) / 60) : null);
