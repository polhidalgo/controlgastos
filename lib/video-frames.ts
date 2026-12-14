// Reads the frame table of a MOV / MP4 (iPhone video) in the browser. Only the `moov` box is read, never the
// video data, so a 200 MB clip costs a few hundred KB. Gives the time of every frame on the <video> timeline,
// which lets the CMJ tool step exactly one frame at a time.

export type VideoFrameTable = {
  /** Presentation time (s) of every frame, ascending, on the same timeline as video.currentTime. */
  times: number[];
  /** Median frame rate of the file. */
  fps: number;
  durationSec: number;
  codec: string | null;
  /** False when the table couldn't be read and frames were assumed at 30 fps. */
  exact: boolean;
};

type Box = { type: string; start: number; end: number };

const fourcc = (dv: DataView, p: number) =>
  String.fromCharCode(dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2), dv.getUint8(p + 3));

function children(dv: DataView, start: number, end: number): Box[] {
  const out: Box[] = [];
  let p = start;
  while (p + 8 <= end) {
    let size = dv.getUint32(p);
    const type = fourcc(dv, p + 4);
    let header = 8;
    if (size === 1) {
      size = Number(dv.getBigUint64(p + 8));
      header = 16;
    } else if (size === 0) size = end - p;
    if (size < header || p + size > end) break;
    out.push({ type, start: p + header, end: p + size });
    p += size;
  }
  return out;
}

const child = (dv: DataView, box: Box | undefined, type: string) =>
  box ? children(dv, box.start, box.end).find((b) => b.type === type) : undefined;

/** Finds a top-level box by reading only box headers from the file. */
async function topLevel(file: Blob, type: string): Promise<{ offset: number; size: number } | null> {
  let offset = 0;
  for (let guard = 0; offset + 8 <= file.size && guard < 10_000; guard++) {
    const head = new DataView(await file.slice(offset, offset + 16).arrayBuffer());
    let size = head.getUint32(0);
    if (size === 1) size = Number(head.getBigUint64(8));
    else if (size === 0) size = file.size - offset;
    if (size < 8) return null;
    if (fourcc(head, 4) === type) return { offset, size };
    offset += size;
  }
  return null;
}

/** timescale + duration of an mvhd / mdhd box (version 0 or 1). */
function timescaleOf(dv: DataView, box: Box) {
  const v = dv.getUint8(box.start);
  return v === 1
    ? { timescale: dv.getUint32(box.start + 20), duration: Number(dv.getBigUint64(box.start + 24)) }
    : { timescale: dv.getUint32(box.start + 12), duration: dv.getUint32(box.start + 16) };
}

export async function readFrameTable(file: Blob): Promise<VideoFrameTable | null> {
  const moovAt = await topLevel(file, "moov");
  if (!moovAt || moovAt.size > 64 * 1024 * 1024) return null;
  const dv = new DataView(await file.slice(moovAt.offset, moovAt.offset + moovAt.size).arrayBuffer());
  const moov: Box = { type: "moov", start: 8, end: dv.byteLength };
  const mvhd = child(dv, moov, "mvhd");
  const movieTs = mvhd ? timescaleOf(dv, mvhd).timescale : 600;

  for (const trak of children(dv, moov.start, moov.end).filter((b) => b.type === "trak")) {
    const mdia = child(dv, trak, "mdia");
    const hdlr = child(dv, mdia, "hdlr");
    if (!hdlr || fourcc(dv, hdlr.start + 8) !== "vide") continue;
    const mdhd = child(dv, mdia, "mdhd");
    const stbl = child(dv, child(dv, mdia, "minf"), "stbl");
    const stts = child(dv, stbl, "stts");
    if (!mdhd || !stbl || !stts) continue;
    const { timescale, duration } = timescaleOf(dv, mdhd);

    // Decode times from stts, plus composition offsets from ctts (B-frames).
    const dts: number[] = [];
    let t = 0;
    const sttsCount = dv.getUint32(stts.start + 4);
    for (let e = 0; e < sttsCount; e++) {
      const count = dv.getUint32(stts.start + 8 + e * 8);
      const delta = dv.getUint32(stts.start + 12 + e * 8);
      if (dts.length + count > 2_000_000) return null;
      for (let k = 0; k < count; k++, t += delta) dts.push(t);
    }
    const pts = dts.slice();
    const ctts = child(dv, stbl, "ctts");
    if (ctts) {
      const n = dv.getUint32(ctts.start + 4);
      let i = 0;
      for (let e = 0; e < n && i < pts.length; e++) {
        const count = dv.getUint32(ctts.start + 8 + e * 8);
        const offset = dv.getInt32(ctts.start + 12 + e * 8);
        for (let k = 0; k < count && i < pts.length; k++, i++) pts[i] += offset;
      }
    }

    // Edit list: maps media time onto the presentation timeline (empty edits, start offsets, rate changes).
    const elst = child(dv, child(dv, trak, "edts"), "elst");
    const segments: { presStart: number; mediaStart: number; mediaEnd: number; rate: number }[] = [];
    if (elst) {
      const v = dv.getUint8(elst.start);
      const n = dv.getUint32(elst.start + 4);
      const entry = v === 1 ? 20 : 12;
      let presStart = 0;
      for (let e = 0; e < n; e++) {
        const p = elst.start + 8 + e * entry;
        const segDur = (v === 1 ? Number(dv.getBigUint64(p)) : dv.getUint32(p)) / movieTs;
        const mediaTime = v === 1 ? Number(dv.getBigInt64(p + 8)) : dv.getInt32(p + 4);
        const rate = dv.getInt32(p + (v === 1 ? 16 : 8)) / 65536 || 1;
        if (mediaTime >= 0) {
          const mediaStart = mediaTime / timescale;
          segments.push({ presStart, mediaStart, mediaEnd: mediaStart + segDur * rate, rate });
        }
        presStart += segDur;
      }
    }
    const toPresentation = (m: number) => {
      if (!segments.length) return m;
      for (const s of segments) if (m >= s.mediaStart - 1e-9 && m < s.mediaEnd - 1e-9) return s.presStart + (m - s.mediaStart) / s.rate;
      return null;
    };

    const times = pts
      .map((p) => toPresentation(p / timescale))
      .filter((x): x is number => x != null && x >= -1e-6)
      .sort((a, b) => a - b);
    if (times.length < 2) return null;

    const deltas = times.slice(1).map((x, i) => x - times[i]).filter((d) => d > 1e-6).sort((a, b) => a - b);
    const median = deltas[Math.floor(deltas.length / 2)] ?? 1 / 30;
    const stsd = child(dv, stbl, "stsd");
    return {
      times,
      fps: 1 / median,
      durationSec: duration / timescale,
      codec: stsd ? fourcc(dv, stsd.start + 12) : null,
      exact: true,
    };
  }
  return null;
}

/** When the table can't be read: frames assumed every 1/30 s over the element's duration. */
export function assumedTable(durationSec: number, fps = 30): VideoFrameTable {
  const n = Math.max(1, Math.floor(durationSec * fps));
  return { times: Array.from({ length: n }, (_, i) => i / fps), fps, durationSec, codec: null, exact: false };
}

/** Seek target that lands inside frame i (its midpoint), so the browser shows exactly that frame. */
export function seekTime(table: VideoFrameTable, i: number) {
  const t = table.times[i];
  const next = table.times[i + 1] ?? t + 1 / table.fps;
  return t + (next - t) / 2;
}
