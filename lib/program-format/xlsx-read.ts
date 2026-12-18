// Reads a program from the standard .xlsx template and checks it. Every problem comes back with its sheet,
// row and column so it can be fixed in Excel; the program is only returned when there are no errors.
import { readXlsx, WorkbookLimitError, type CellValue, type Sheet } from "./xlsx-cells";
import {
  DAYS,
  EXERCISE_TYPES,
  FORMAT_VERSION,
  GUIDE_SECTIONS,
  LIFT_KINDS,
  LIFT_UNITS,
  PLAN_TYPES,
  setsFromLabel,
  type ExerciseDef,
  type ExerciseType,
  type GuideSection,
  type PlanType,
  type ProgramDefinition,
  type ScheduleDay,
} from "./definition";
import { INFO_SHEETS, norm, PROGRAM_FIELDS, SHEETS, type SheetSpec } from "./sheets";

export type { Issue } from "./definition";
import type { Issue } from "./definition";
export type ParseResult = { program: ProgramDefinition | null; issues: Issue[] };

// ─── Cell helpers ────────────────────────────────────────────────────────────

/** Plain text of a cell (shared or inline string, formula result, number, boolean). */
export function cellText(v: CellValue): string {
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return String(Number(v.toPrecision(12)));
  return String(v);
}

const cellNumber = (v: CellValue): number | null => {
  if (typeof v === "number") return v;
  const t = cellText(v).replace(",", ".").replace(/\s/g, "");
  if (!t) return null;
  const n = Number(t.replace(/%$/, ""));
  return Number.isFinite(n) ? n : NaN;
};

const ALIASES = {
  type: {
    calentamiento: "Warm-up",
    warmup: "Warm-up",
    halterofilia: "Weightlifting",
    principal: "Main",
    basico: "Main",
    salto: "Jump",
    saltos: "Jump",
    pliometria: "Jump",
    potencia: "Power",
    accesorio: "Accessory",
  } as Record<string, ExerciseType>,
  day: {
    monday: "Mon", lun: "Mon", lunes: "Mon", tuesday: "Tue", mar: "Tue", martes: "Tue", wednesday: "Wed", mie: "Wed", miercoles: "Wed",
    thursday: "Thu", jue: "Thu", jueves: "Thu", friday: "Fri", vie: "Fri", viernes: "Fri", saturday: "Sat", sab: "Sat", sabado: "Sat",
    sunday: "Sun", dom: "Sun", domingo: "Sun",
  } as Record<string, ScheduleDay["day"]>,
  plan: {
    sesion: "Session", fuerza: "Session", tatami: "Mat", descanso: "Rest", acondicionamiento: "Conditioning",
    tatamiacondicionamientoopcional: "Mat + optional conditioning",
  } as Record<string, PlanType>,
};
const pick = <T extends string>(value: string, allowed: readonly T[], aliases: Record<string, T> = {}): T | null => {
  const n = norm(value);
  return allowed.find((a) => norm(a) === n) ?? aliases[n] ?? null;
};

/** "3" → [3], "1-3" → [1,2,3], "1,2,5" → [1,2,5]. */
export function parseWeeks(raw: string): number[] | null {
  const parts = raw.split(/[,;]/).map((p) => p.trim()).filter(Boolean);
  const out: number[] = [];
  for (const p of parts) {
    const m = p.match(/^(\d+)\s*(?:[-–]\s*(\d+))?$/);
    if (!m) return null;
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a<1 || b > 52 || b<a || out.length+b-a+1>52) return null;
    for (let w = a; w <= b; w++) out.push(w);
  }
  return out.length ? out : null;
}

// ─── Sheet reading ───────────────────────────────────────────────────────────

type Row = { row: number; get: (key: string) => CellValue; text: (key: string) => string; num: (key: string) => number | null };

function findSheet(sheets: Sheet[], names: string[]): Sheet | undefined {
  const wanted = names.map(norm);
  return sheets.find((ws) => wanted.includes(norm(ws.name)));
}

/** Rows of a table sheet keyed by column; the header row is the first of the top 6 rows that matches 2+ known headers. */
function readTable(ws: Sheet, spec: SheetSpec, issues: Issue[]): Row[] {
  let headerRow = 0;
  let map = new Map<string, number>();
  for (let r = 1; r <= Math.min(6, ws.rowCount) && !headerRow; r++) {
    const m = new Map<string, number>();
    ws.row(r).forEach((value, col) => {
      const h = norm(cellText(value));
      const c = spec.cols.find((x) => norm(x.header) === h || (x.aliases ?? []).some((a) => norm(a) === h));
      if (c && !m.has(c.key)) m.set(c.key, col);
    });
    if (m.size >= Math.min(2, spec.cols.length)) {
      headerRow = r;
      map = m;
    }
  }
  if (!headerRow) {
    issues.push({ level: "error", sheet: ws.name, row: 1, message: `No header row found. Expected: ${spec.cols.map((c) => c.header).join(", ")}.` });
    return [];
  }
  for (const c of spec.cols.filter((x) => x.required && !map.has(x.key))) {
    issues.push({ level: "error", sheet: ws.name, row: headerRow, column: c.header, message: `Missing column "${c.header}".` });
  }
  const rows: Row[] = [];
  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const get = (key: string) => {
      const col = map.get(key);
      if (!col) return null;
      // A video cell can show a label and link elsewhere: the link is what counts.
      if (key === "video") return ws.link(r, col) ?? ws.cell(r, col);
      return ws.cell(r, col);
    };
    if (spec.cols.every((c) => !cellText(get(c.key)))) continue;
    rows.push({ row: r, get, text: (k) => cellText(get(k)), num: (k) => cellNumber(get(k)) });
  }
  return rows;
}

// ─── Parse + validate ────────────────────────────────────────────────────────

export async function parseProgramWorkbook(data: ArrayBuffer | Uint8Array): Promise<ParseResult> {
  const issues: Issue[] = [];
  let wb: Sheet[];
  try {
    wb = await readXlsx(data);
  } catch (e) {
    if (e instanceof WorkbookLimitError) return {program:null,issues:[{level:"error",sheet:"(file)",message:e.message}]};
    return { program: null, issues: [{ level: "error", sheet: "(file)", message: "This isn't a readable .xlsx file." }] };
  }
  const err = (sheet: string, message: string, row?: number, column?: string) => issues.push({ level: "error", sheet, row, column, message });
  const warn = (sheet: string, message: string, row?: number, column?: string) => issues.push({ level: "warning", sheet, row, column, message });

  // Program (field | value)
  const progWs = findSheet(wb, [INFO_SHEETS.program, "Programa general", "Resumen"]);
  const fields: Record<string, CellValue> = {};
  if (!progWs) err(INFO_SHEETS.program, 'Sheet "Program" is missing.');
  else {
    for (const { number } of progWs.rows()) {
      const label = norm(cellText(progWs.cell(number, 1)));
      const f = PROGRAM_FIELDS.find((x) => norm(x.label) === label || x.aliases.some((a) => norm(a) === label));
      if (f) fields[f.key] = progWs.cell(number, 2);
    }
  }
  const name = cellText(fields.name ?? null);
  const weeks = cellNumber(fields.weeks ?? null);
  const version = cellNumber(fields.formatVersion ?? null);
  if (progWs && !name) err(INFO_SHEETS.program, "Name is empty.", undefined, "Name");
  if (progWs && (weeks == null || !Number.isInteger(weeks) || weeks < 1 || weeks > 52)) err(INFO_SHEETS.program, "Weeks must be a whole number from 1 to 52.", undefined, "Weeks");
  if (version != null && version !== FORMAT_VERSION) warn(INFO_SHEETS.program, `Format version ${version}; this app reads version ${FORMAT_VERSION}.`);
  const W = weeks && Number.isInteger(weeks) && weeks<=52 && weeks>0 ? weeks : 0;

  const table = (key: keyof typeof SHEETS, required: boolean) => {
    const spec = SHEETS[key];
    const ws = findSheet(wb, [spec.name, ...(spec.aliases ?? [])]);
    if (!ws) {
      if (required) err(spec.name, `Sheet "${spec.name}" is missing.`);
      return { rows: [] as Row[], sheet: spec.name, present: false };
    }
    return { rows: readTable(ws, spec, issues), sheet: ws.name, present: true };
  };

  // Sessions
  const S = table("sessions", true);
  const sessions = S.rows.map((r) => ({ row: r.row, code: r.text("code"), name: r.text("name"), focus: r.text("focus"), duration: r.text("duration") }));
  const codes = new Set<string>();
  for (const s of sessions) {
    if (!/^[A-Za-z0-9]{1,12}$/.test(s.code)) err(S.sheet, `Session code "${s.code}" must be 1–12 letters or digits.`, s.row, "Code");
    else if (codes.has(s.code)) err(S.sheet, `Session code "${s.code}" is repeated.`, s.row, "Code");
    codes.add(s.code);
  }
  if (S.present && (sessions.length < 1 || sessions.length > 7)) err(S.sheet, "Write between 1 and 7 sessions.");

  // Schedule
  const SC = table("schedule", true);
  const schedule: ScheduleDay[] = [];
  for (const r of SC.rows) {
    const day = pick(r.text("day"), DAYS, ALIASES.day);
    const plan = pick(r.text("plan"), PLAN_TYPES, ALIASES.plan);
    const session = r.text("session") || null;
    if (!day) { err(SC.sheet, `Day "${r.text("day")}" must be Mon…Sun.`, r.row, "Day"); continue; }
    if (schedule.some((d) => d.day === day)) { err(SC.sheet, `${day} appears twice.`, r.row, "Day"); continue; }
    if (!plan) { err(SC.sheet, `Plan "${r.text("plan")}" must be one of: ${PLAN_TYPES.join(", ")}.`, r.row, "Plan"); continue; }
    if (plan === "Session" && (!session || !codes.has(session))) err(SC.sheet, `Session "${session ?? ""}" isn't in Sessions.`, r.row, "Session");
    if (plan==="Session" && schedule.some(d=>d.session===session)) err(SC.sheet,`Session ${session} already has a day. Use a distinct session code.`,r.row,"Session");
    schedule.push({ day, plan, session: plan === "Session" ? session : null, note: r.text("note"), duration: r.text("duration") });
  }
  for (const d of DAYS) {
    if (SC.present && !schedule.some((x) => x.day === d)) {
      warn(SC.sheet, `${d} is missing — taken as Rest.`);
      schedule.push({ day: d, plan: "Rest", session: null, note: "", duration: "" });
    }
  }
  schedule.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day));
  for (const c of codes) if (SC.present && !schedule.some((d) => d.session === c)) warn(SC.sheet, `Session ${c} has no day in the week.`);

  // Phases
  const P = table("phases", false);
  if (!P.present) warn(SHEETS.phases.name, "No Phases sheet — the program will have no mesocycles.");
  const phases = P.rows.map((r) => {
    const fromWeek = r.num("fromWeek");
    const toWeek = r.num("toWeek");
    if (!Number.isInteger(fromWeek) || !Number.isInteger(toWeek) || fromWeek! < 1 || toWeek! > W || fromWeek! > toWeek!) {
      err(P.sheet, `Weeks ${r.text("fromWeek")}–${r.text("toWeek")} must be within 1–${W || "?"} and in order.`, r.row, "From week");
    }
    return {
      name: r.text("name"), fromWeek: fromWeek ?? 0, toWeek: toWeek ?? 0, goal: r.text("goal"), mainLifts: r.text("mainLifts"),
      weightlifting: r.text("weightlifting"), plyometrics: r.text("plyometrics"), conditioning: r.text("conditioning"),
    };
  });
  for (let w = 1; w <= W && P.present; w++) {
    const n = phases.filter((p) => w >= p.fromWeek && w <= p.toWeek).length;
    if (n > 1) err(P.sheet, `Week ${w} is in ${n} phases.`);
    if (n === 0) warn(P.sheet, `Week ${w} isn't in any phase.`);
  }

  // Weeks
  const WK = table("weeks", false);
  const weekNotes = WK.rows
    .map((r) => {
      const week = r.num("week");
      if (!Number.isInteger(week) || week! < 1 || week! > W) err(WK.sheet, `Week "${r.text("week")}" must be within 1–${W || "?"}.`, r.row, "Week");
      return { week: week ?? 0, note: r.text("note") };
    })
    .filter((n) => n.note);

  // Lifts
  const L = table("lifts", false);
  const lifts = L.rows.map((r) => {
    const u = r.text("unit").toLowerCase().replace(/\s/g, "").replace("mano", "hand");
    const unit = LIFT_UNITS.find((x) => x === u) ?? null;
    const kind = pick(r.text("kind"), LIFT_KINDS);
    const key = r.text("key");
    if (!/^[A-Za-z][A-Za-z0-9]{0,23}$/.test(key)) err(L.sheet, `Key "${key}" must start with a letter and use letters/digits only.`, r.row, "Key");
    if (!unit) err(L.sheet, `Unit "${r.text("unit")}" must be kg, +kg or kg/hand.`, r.row, "Unit");
    if (!kind) err(L.sheet, `Kind "${r.text("kind")}" must be strength, weightlifting or bodyweight.`, r.row, "Kind");
    return {
      row: r.row, key, name: r.text("name"), short: r.text("short") || r.text("name").toLowerCase(), unit: unit ?? "kg", kind: kind ?? "strength",
      exercises: r.text("exercises").split(/\n|;/).map((x) => x.trim()).filter(Boolean),
      related: r.text("related").split(/\n|;/).map((x) => x.trim()).filter(Boolean),
    };
  });
  const liftKeys = new Set<string>();
  const owners=new Map<string,string>();
  for(const l of lifts) for(const name of l.exercises) {
    const previous=owners.get(name);
    if (previous && previous!==l.key) err(L.sheet,`${name} already counts toward ${previous}. Use one lift per exercise.`,l.row,"Counts from");
    owners.set(name,l.key);
  }
  for (const l of lifts) {
    if (liftKeys.has(l.key)) err(L.sheet, `Key "${l.key}" is repeated.`, l.row, "Key");
    liftKeys.add(l.key);
  }

  // Exercises
  const E = table("exercises", true);
  const exercises: (ExerciseDef & { row: number })[] = [];
  for (const r of E.rows) {
    const col = (k: string) => SHEETS.exercises.cols.find((c) => c.key === k)!.header;
    const weekList = parseWeeks(r.text("week"));
    const session = r.text("session");
    const order = r.text("order");
    const type = pick(r.text("type"), EXERCISE_TYPES, ALIASES.type);
    const nm = r.text("name");
    const setsLabel = r.text("setsLabel").replace(/\s/g, "");
    const pctRaw = r.num("pct");
    const pct = pctRaw == null ? null : Number.isNaN(pctRaw) ? NaN : pctRaw > 1.5 ? Math.round(pctRaw * 10) / 1000 : pctRaw;
    const lift = r.text("lift") || null;
    const contacts = r.num("contactsPerSet");
    const video = r.text("video") || null;
    let ok = true;
    const bad = (column: string, message: string) => {
      err(E.sheet, message, r.row, column);
      ok = false;
    };
    if (!weekList || weekList.some((w) => w < 1 || w > W)) bad(col("week"), `Week "${r.text("week")}" must be within 1–${W || "?"} (a number, 1-3 or 1,2,5).`);
    if (!codes.has(session)) bad(col("session"), `Session "${session}" isn't in Sessions.`);
    if (!/^\d+[a-z]?$/i.test(order)) bad(col("order"), `Order "${order}" must be a number, optionally with a letter (4a).`);
    if (!type) bad(col("type"), `Type "${r.text("type")}" must be one of: ${EXERCISE_TYPES.join(", ")}.`);
    if (!nm) bad(col("name"), "Exercise name is empty.");
    if (setsFromLabel(setsLabel)>20) bad(col("setsLabel"),"Maximum 20 sets per exercise.");
    if (!/^\d+(\+\d+)*$/.test(setsLabel) || setsFromLabel(setsLabel) < 1) bad(col("setsLabel"), `Sets "${r.text("setsLabel")}" must be a number like 4 or 1+3.`);
    if (pct != null && (Number.isNaN(pct) || pct <= 0 || pct > 1.2)) bad(col("pct"), `% 1RM "${r.text("pct")}" must be like 80% or 0.8.`);
    if (pct != null && !Number.isNaN(pct) && !lift) bad(col("lift"), "% 1RM needs a 1RM lift.");
    if (lift && !liftKeys.has(lift)) bad(col("lift"), `1RM lift "${lift}" isn't in Lifts.`);
    if (contacts != null && (Number.isNaN(contacts) || contacts < 0)) bad(col("contactsPerSet"), "Contacts/set must be 0 or more.");
    if (video && !/^https?:\/\//i.test(video)) warn(E.sheet, `Video "${video}" isn't a link.`, r.row, col("video"));
    if (type && type !== "Warm-up" && !r.text("reps")) warn(E.sheet, "Reps is empty.", r.row, col("reps"));
    if (!ok) continue;
    for (const week of weekList!) {
      exercises.push({
        row: r.row, week, session, order: order.toLowerCase(), block: r.text("block") || type!, type: type!, name: nm, setsLabel,
        sets: setsFromLabel(setsLabel), reps: r.text("reps"), intensity: r.text("intensity"), pct, lift, rest: r.text("rest"),
        notes: r.text("notes"), video, contactsPerSet: contacts ?? 0,
      });
    }
  }
  const seen = new Map<string, number>();
  for (const e of exercises) {
    const k = `${e.week}|${e.session}|${e.order}`;
    if (seen.has(k)) err(E.sheet, `Week ${e.week}, session ${e.session}, order ${e.order} is already used (row ${seen.get(k)}).`, e.row, "Order");
    else seen.set(k, e.row);
  }
  for (let w = 1; w <= W; w++) if (E.present && !exercises.some((e) => e.week === w)) warn(E.sheet, `Week ${w} has no exercises.`);
  const names = new Set(exercises.map((e) => e.name));
  for (const l of lifts) for (const x of l.exercises) if (!names.has(x)) warn(L.sheet, `"${x}" isn't an exercise of this program (it will only count if you swap to it).`, l.row, "Counts from");
  for (const l of lifts) {
    for (const x of l.related) {
      if (l.exercises.includes(x)) warn(L.sheet, `"${x}" is in Counts from already; as a variant it is ignored.`, l.row, "Variants");
      else if (!names.has(x)) warn(L.sheet, `"${x}" isn't an exercise of this program (it will only count if you swap to it).`, l.row, "Variants");
    }
    l.related = l.related.filter((x) => !l.exercises.includes(x));
  }

  // Standards
  const ST = table("standards", false);
  const standards = ST.rows.map((r) => {
    const goal = r.num("goal");
    const reps = r.num("reps");
    const ls = r.text("lifts").split(/[;,\n]/).map((x) => x.trim()).filter(Boolean);
    if (goal == null || Number.isNaN(goal) || goal <= 0) err(ST.sheet, "Goal × BW must be a number above 0.", r.row, "Goal × BW");
    if (reps != null && (Number.isNaN(reps) || reps < 1)) err(ST.sheet, "Reps must be 1 or more.", r.row, "Reps");
    for (const k of ls) if (!liftKeys.has(k)) err(ST.sheet, `Lift "${k}" isn't in Lifts.`, r.row, "Lifts");
    const opt = (k: string) => {
      const v = r.num(k);
      return v == null || Number.isNaN(v) ? null : v;
    };
    return { label: r.text("label"), target: r.text("target"), goal: goal ?? 0, rangeFrom: opt("rangeFrom"), rangeTo: opt("rangeTo"), reps: reps ?? 1, lifts: ls };
  });

  // Conditioning, protocols, guide
  const C = table("conditioning", false);
  const conditioning = C.rows.map((r) => {
    const week = r.num("week");
    if (!Number.isInteger(week) || week! < 1 || week! > W) err(C.sheet, `Week "${r.text("week")}" must be within 1–${W || "?"}.`, r.row, "Week");
    return { week: week ?? 0, system: r.text("system"), main: r.text("main"), alternative: r.text("alternative"), optional: r.text("optional"), video: r.text("video") || null };
  });
  for (let w=1;w<=W;w++) {
    for(const d of schedule) if(d.session && !exercises.some(e=>e.week===w && e.session===d.session))
      warn(E.sheet,`Week ${w} has no exercises for scheduled session ${d.session}.`);
    if(schedule.some(d=>d.plan==="Mat + optional conditioning") && !conditioning.some(c=>c.week===w && c.optional))
      warn(SHEETS.conditioning.name,`Week ${w} has no optional conditioning protocol.`);
    if(conditioning.length && schedule.some(d=>d.plan.includes("onditioning")) && !conditioning.some(c=>c.week===w))
      warn(SHEETS.conditioning.name,`Week ${w} has no conditioning protocol.`);
  }
  if (!conditioning.length && schedule.some((d) => d.plan.includes("onditioning"))) warn(SHEETS.conditioning.name, "The Schedule has conditioning days but there's no Conditioning sheet.");
  const PR = table("protocols", false);
  const protocols = PR.rows.map((r) => ({
    code: r.text("code"), system: r.text("system"), name: r.text("name"), work: r.text("work"), rest: r.text("rest"), sets: r.text("sets"),
    intensity: r.text("intensity"), equipment: r.text("equipment"), purpose: r.text("purpose"), video: r.text("video") || null,
  }));
  const G = table("guide", false);
  const guide = G.rows.flatMap((r) => {
    const section = pick(r.text("section"), GUIDE_SECTIONS) as GuideSection | null;
    if (!section) {
      err(G.sheet, `Section "${r.text("section")}" must be one of: ${GUIDE_SECTIONS.join(", ")}.`, r.row, "Section");
      return [];
    }
    return [{ section, title: r.text("title"), text: r.text("text"), video: r.text("video") || null }];
  });

  if (issues.some((i) => i.level === "error")) return { program: null, issues };

  const sessionOrder = (c: string) => sessions.findIndex((s) => s.code === c);
  exercises.sort((a, b) => a.week - b.week || sessionOrder(a.session) - sessionOrder(b.session) || a.row - b.row);
  return {
    issues,
    program: {
      formatVersion: FORMAT_VERSION,
      name,
      description: cellText(fields.description ?? null),
      coachContext: cellText(fields.coachContext ?? null),
      method: cellText(fields.method ?? null),
      standardsBy: cellText(fields.standardsBy ?? null),
      weeks: W,
      sessions: sessions.map(({ row: _r, ...s }) => s),
      schedule,
      phases,
      weekNotes,
      exercises: exercises.map(({ row: _r, ...e }) => e),
      lifts: lifts.map(({ row: _r, ...l }) => l),
      standards,
      conditioning,
      protocols,
      guide,
    },
  };
}
