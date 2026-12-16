// Writes a program (and, when exporting from the app, its progress) to the standard .xlsx template.
import ExcelJS from "exceljs";
import { DAYS, EXERCISE_TYPES, FORMAT_VERSION, GUIDE_SECTIONS, LIFT_KINDS, LIFT_UNITS, PLAN_TYPES, type ProgramDefinition } from "./definition";
import { INFO_SHEETS, OUTPUT_SHEETS, PROGRAM_FIELDS, SHEETS, type SheetSpec } from "./sheets";
import type { Progression } from "./progression";

const INK = "FF1D1D1B";
const YELLOW = "FFF2E52B";
const CREAM = "FFFBF7E8";
const GREY = "FFE7E4DA";
const GREEN = "FFD7F0E2";
const AMBER = "FFFCEBC8";
const RED = "FFF9D6D5";

const fill = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const link = (url: string | null) => (url ? { text: url, hyperlink: url } : null);

function header(ws: ExcelJS.Worksheet, row: number, values: string[], input: boolean, height = 20) {
  const r = ws.getRow(row);
  values.forEach((v, i) => {
    const c = r.getCell(i + 1);
    c.value = v;
    c.font = { bold: true, color: { argb: input ? INK : "FFFFFFFF" } };
    c.fill = fill(input ? YELLOW : INK);
    c.alignment = { vertical: "middle", wrapText: true };
    c.border = { bottom: { style: "thin", color: { argb: INK } } };
  });
  r.height = height;
}

function tableSheet(wb: ExcelJS.Workbook, spec: SheetSpec, rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(spec.name, { views: [{ state: "frozen", ySplit: 1 }], properties: { tabColor: { argb: YELLOW } } });
  ws.columns = spec.cols.map((c) => ({ key: c.key, width: c.width }));
  header(ws, 1, spec.cols.map((c) => c.header), true);
  spec.cols.forEach((c, i) => {
    ws.getRow(1).getCell(i + 1).note = `${c.required ? "Required. " : ""}${c.help}`;
  });
  for (const r of rows) {
    const row = ws.addRow(spec.cols.map((c) => r[c.key] ?? null));
    row.alignment = { vertical: "top", wrapText: true };
  }
  return ws;
}

/** Dropdown on a column of an input sheet, from a range of the Lists or another sheet. */
function dropdown(ws: ExcelJS.Worksheet, col: number, formula: string, rows = 2000) {
  const letter = ws.getColumn(col).letter;
  for (let r = 2; r <= rows; r++) {
    ws.getCell(`${letter}${r}`).dataValidation = { type: "list", allowBlank: true, formulae: [formula], showErrorMessage: false };
  }
}

const colIndex = (spec: SheetSpec, key: string) => spec.cols.findIndex((c) => c.key === key) + 1;

export function buildWorkbook(def: ProgramDefinition | null, progression: Progression | null): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "S&C Program app";
  wb.created = new Date();

  instructions(wb);

  // Program (field | value | help)
  const prog = wb.addWorksheet(INFO_SHEETS.program, { properties: { tabColor: { argb: YELLOW } } });
  prog.columns = [{ width: 18 }, { width: 90 }, { width: 50 }];
  header(prog, 1, ["Field", "Value", "Help"], true);
  for (const f of PROGRAM_FIELDS) {
    const value = f.key === "formatVersion" ? FORMAT_VERSION : def ? def[f.key] : null;
    const row = prog.addRow([f.label, value ?? null, f.help]);
    row.alignment = { vertical: "top", wrapText: true };
    row.getCell(1).font = { bold: true };
    row.getCell(3).font = { color: { argb: "FF6B6B66" } };
  }

  const sessions = tableSheet(wb, SHEETS.sessions, def?.sessions ?? []);
  void sessions;
  const schedule = tableSheet(
    wb,
    SHEETS.schedule,
    (def?.schedule ?? DAYS.map((day) => ({ day, plan: "", session: null, note: "", duration: "" }))) as Record<string, unknown>[],
  );
  dropdown(schedule, colIndex(SHEETS.schedule, "day"), "Lists!$C$2:$C$8", 8);
  dropdown(schedule, colIndex(SHEETS.schedule, "plan"), "Lists!$B$2:$B$6", 8);
  dropdown(schedule, colIndex(SHEETS.schedule, "session"), "Sessions!$A$2:$A$20", 8);

  tableSheet(wb, SHEETS.phases, def?.phases ?? []);
  tableSheet(wb, SHEETS.weeks, def?.weekNotes ?? []);

  const ex = tableSheet(
    wb,
    SHEETS.exercises,
    (def?.exercises ?? []).map((e) => ({
      ...e,
      setsLabel: /^\d+$/.test(e.setsLabel) ? Number(e.setsLabel) : e.setsLabel,
      reps: /^\d+$/.test(e.reps) ? Number(e.reps) : e.reps,
      order: /^\d+$/.test(e.order) ? Number(e.order) : e.order,
      video: link(e.video),
      contactsPerSet: e.contactsPerSet || null,
    })),
  );
  ex.getColumn(colIndex(SHEETS.exercises, "pct")).numFmt = "0.0%";
  const exRows = Math.max(2000, (def?.exercises.length ?? 0) + 500);
  dropdown(ex, colIndex(SHEETS.exercises, "session"), "Sessions!$A$2:$A$20", exRows);
  dropdown(ex, colIndex(SHEETS.exercises, "type"), "Lists!$A$2:$A$7", exRows);
  dropdown(ex, colIndex(SHEETS.exercises, "lift"), "Lifts!$A$2:$A$60", exRows);
  ex.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: SHEETS.exercises.cols.length } };

  const lifts = tableSheet(wb, SHEETS.lifts, (def?.lifts ?? []).map((l) => ({ ...l, exercises: l.exercises.join("\n"), related: (l.related ?? []).join("\n") })));
  dropdown(lifts, colIndex(SHEETS.lifts, "unit"), "Lists!$D$2:$D$4", 60);
  dropdown(lifts, colIndex(SHEETS.lifts, "kind"), "Lists!$E$2:$E$4", 60);
  tableSheet(wb, SHEETS.standards, (def?.standards ?? []).map((s) => ({ ...s, lifts: s.lifts.join("; ") })));
  tableSheet(wb, SHEETS.conditioning, (def?.conditioning ?? []).map((c) => ({ ...c, video: link(c.video) })));
  tableSheet(wb, SHEETS.protocols, (def?.protocols ?? []).map((p) => ({ ...p, video: link(p.video) })));
  const guide = tableSheet(wb, SHEETS.guide, (def?.guide ?? []).map((g) => ({ ...g, video: link(g.video) })));
  dropdown(guide, colIndex(SHEETS.guide, "section"), "Lists!$F$2:$F$7", 300);

  progressionSheet(wb, progression);
  logSheet(
    wb,
    OUTPUT_SHEETS.setLog,
    ["Date", "Week", "Session", "Order", "Planned exercise", "Exercise done", "Set", "kg", "Reps", "RPE", "Done"],
    [11, 6, 8, 6, 40, 40, 5, 7, 10, 6, 6],
    progression?.setLog ?? [],
  );
  logSheet(
    wb,
    OUTPUT_SHEETS.sessionLog,
    ["Date", "Week", "Kind", "Session / type", "Status", "Traffic light", "CMJ cm", "Bodyweight", "Minutes", "Session RPE", "Load (RPE×min)", "Avg HR", "Max HR", "TRIMP", "Notes"],
    [11, 6, 12, 22, 11, 12, 8, 10, 8, 10, 13, 8, 8, 8, 50],
    progression?.sessionLog ?? [],
  );

  // Lists for the dropdowns
  const lists = wb.addWorksheet(INFO_SHEETS.lists, { properties: { tabColor: { argb: GREY } } });
  const cols: [string, readonly string[]][] = [
    ["Types", EXERCISE_TYPES],
    ["Plans", PLAN_TYPES],
    ["Days", DAYS],
    ["Units", LIFT_UNITS],
    ["Kinds", LIFT_KINDS],
    ["Guide sections", GUIDE_SECTIONS],
  ];
  lists.columns = cols.map(() => ({ width: 26 }));
  header(lists, 1, cols.map(([h]) => h), false);
  const max = Math.max(...cols.map(([, v]) => v.length));
  for (let i = 0; i < max; i++) lists.addRow(cols.map(([, v]) => v[i] ?? null));

  return wb;
}

// ─── Read-only sheets ────────────────────────────────────────────────────────

function sectionTitle(ws: ExcelJS.Worksheet, text: string, note?: string) {
  ws.addRow([]);
  const r = ws.addRow([text]);
  r.getCell(1).font = { bold: true, size: 13 };
  if (note) {
    const n = ws.addRow([note]);
    n.getCell(1).font = { italic: true, color: { argb: "FF6B6B66" } };
  }
}

function tableRows(ws: ExcelJS.Worksheet, headers: string[], rows: (string | number | null)[][]) {
  header(ws, ws.rowCount + 1, headers, false, 44);
  for (const r of rows) {
    const row = ws.addRow(r);
    row.alignment = { vertical: "top", wrapText: true };
  }
}

const verdictFill = (v: string) => (v === "Improved" ? GREEN : v === "Dropped" ? RED : v === "Maintained" ? AMBER : null);

function progressionSheet(wb: ExcelJS.Workbook, p: Progression | null) {
  const ws = wb.addWorksheet(OUTPUT_SHEETS.progression, { properties: { tabColor: { argb: INK } } });
  ws.columns = [{ width: 28 }, { width: 14 }, { width: 14 }, { width: 14 }, ...Array.from({ length: 16 }, () => ({ width: 11 }))];
  const t = ws.addRow([`Progression${p ? ` · ${p.program}` : ""}`]);
  t.getCell(1).font = { bold: true, size: 16 };
  const sub = ws.addRow([
    p
      ? `Generated by the app on ${p.exportedOn}. Read-only: the importer ignores this sheet. Use it to judge whether the program worked before writing the next one.`
      : "Filled in by the app when you export a program. Read-only: the importer ignores this sheet.",
  ]);
  sub.getCell(1).font = { italic: true, color: { argb: "FF6B6B66" } };
  if (!p) return;

  sectionTitle(ws, "Summary");
  for (const s of p.summary) {
    const r = ws.addRow([s.label, s.value]);
    r.getCell(1).font = { bold: true };
  }

  sectionTitle(
    ws,
    "Did it work? — 1RMs and best estimated 1RM per week",
    "Verdict compares the best e1RM of the first and the last week the lift was trained: ≥ +2.5 % improved, ≤ −2.5 % dropped, in between maintained. 1RM now never goes down (only raised by sets or typed).",
  );
  const weeks = Array.from({ length: p.weeks }, (_, i) => `W${i + 1}`);
  tableRows(
    ws,
    ["Lift", "Unit", "1RM at start", "1RM now", ...weeks, "Weeks compared", "Change %", "Verdict"],
    p.lifts.map((l) => [
      l.name,
      l.unit,
      l.start,
      l.now,
      ...l.weekly,
      l.firstWeek && l.lastWeek && l.firstWeek !== l.lastWeek ? `W${l.firstWeek} → W${l.lastWeek}` : "",
      l.trendPct,
      l.verdict,
    ]),
  );
  colourVerdicts(ws, p.lifts.length, 4 + p.weeks + 3);

  if (p.standards.length) {
    sectionTitle(ws, "Strength standards", "Goals to chase, not requirements, at your current bodyweight.");
    tableRows(
      ws,
      ["Standard", "Target", "Goal for you", "At start", "Now", "% at start", "% now"],
      p.standards.map((s) => [s.label, s.target, s.goal, s.start, s.now, s.startPct, s.nowPct]),
    );
  }

  sectionTitle(ws, "Week by week", "Weeks not reached yet are left blank.");
  tableRows(
    ws,
    [
      "Week",
      "Phase",
      "Sessions done / planned",
      "Sets done / planned",
      "Tonnage kg",
      "Jump contacts done / planned",
      "Avg session RPE",
      "Strength load",
      "Mat sessions",
      "Mat load",
      "Conditioning",
      "CMJ cm",
      "CMJ vs baseline %",
      "Bodyweight",
      "Green",
      "Amber",
      "Red",
    ],
    p.weekly.map((w) =>
      w.reached
        ? [
            w.week,
            w.phase,
            `${w.sessionsDone} / ${w.sessionsPlanned}`,
            `${w.setsDone} / ${w.setsPlanned}`,
            w.tonnage,
            `${w.contactsDone} / ${w.contactsPlanned}`,
            w.avgRpe,
            w.strengthLoad,
            w.matSessions,
            w.matLoad,
            w.conditioning,
            w.cmj,
            w.cmjVsBaselinePct,
            w.bodyweight,
            w.green,
            w.amber,
            w.red,
          ]
        : [w.week, w.phase, `– / ${w.sessionsPlanned}`, `– / ${w.setsPlanned}`, null, `– / ${w.contactsPlanned}`],
    ),
  );

  sectionTitle(ws, "Every loaded exercise — first vs last time", "e1RM from the best set of that week (reps + reps in reserve); swapped-in exercises show what they replaced.");
  tableRows(
    ws,
    ["Exercise", "Type", "Swapped in for", "Weeks", "First", "e1RM", "Last", "e1RM", "Change %", "Verdict"],
    p.exercises.map((e) => [e.name, e.type, e.swappedFor, e.weeks, e.first, e.firstE1rm, e.last, e.lastE1rm, e.changePct, e.verdict]),
  );
  colourVerdicts(ws, p.exercises.length, 10);

  sectionTitle(ws, "Notes & swaps");
  tableRows(ws, ["Week", "Day", "Exercise", "Kind", "Text"], p.notes.map((n) => [n.week, n.day, n.exercise, n.kind, n.text]));
}

/** Colours the verdict column of the last `count` rows. */
function colourVerdicts(ws: ExcelJS.Worksheet, count: number, col: number) {
  for (let r = ws.rowCount - count + 1; r <= ws.rowCount; r++) {
    const c = ws.getRow(r).getCell(col);
    const f = verdictFill(String(c.value ?? ""));
    if (f) c.fill = fill(f);
  }
}

function logSheet(wb: ExcelJS.Workbook, name: string, headers: string[], widths: number[], rows: (string | number | null)[][]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }], properties: { tabColor: { argb: INK } } });
  ws.columns = widths.map((w) => ({ width: w }));
  header(ws, 1, headers, false);
  for (const r of rows) ws.addRow(r);
  if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
}

// ─── Instructions (Spanish) ──────────────────────────────────────────────────

function instructions(wb: ExcelJS.Workbook) {
  const ws = wb.addWorksheet(INFO_SHEETS.instructions, { properties: { tabColor: { argb: CREAM } } });
  ws.columns = [{ width: 24 }, { width: 110 }];
  const title = ws.addRow([`Plantilla de programa S&C · formato v${FORMAT_VERSION}`]);
  title.getCell(1).font = { bold: true, size: 16 };
  const lines: [string, string][] = [
    ["Cómo se usa", "Rellena las hojas amarillas y súbela en la app (Programs → Import). La app la valida, te enseña los errores con su hoja y fila, y una vista previa antes de activarla."],
    ["Hojas negras", "Progression, Set log y Session log las genera la app al exportar: qué has hecho y si el programa ha funcionado. Se ignoran al importar."],
    ["Reglas", "Una fila por ejercicio, sesión y semana. Sin celdas combinadas. No cambies los nombres de las cabeceras (también valen en español: Semana, Día, Ejercicio…)."],
    ["", ""],
    ["Program", "Nombre, número de semanas, descripción y el contexto que lee el agente de la revisión semanal (deporte, método, reglas del programa)."],
    ["Sessions", "Las sesiones de fuerza de la semana (2 a 7). Código corto: A, B, C, D… Es lo que usan Exercises y Schedule."],
    ["Schedule", "La semana tipo de lunes a domingo: Session (con su código), Mat, Mat + optional conditioning, Conditioning o Rest."],
    ["Phases", "Mesociclos con su semana inicial y final; deben cubrir todas las semanas."],
    ["Weeks", "Opcional: una nota por semana (altura de caída, descarga, test…)."],
    ["Exercises", "El programa. Week acepta un número, un rango (1-3) o una lista (1,2,5) para repetir la fila. Order: 1, 2, 3…; el mismo número con letra (4a, 4b) es una superserie. % 1RM (80% o 0,8) necesita 1RM lift."],
    ["Type", "Warm-up: solo se marca. Weightlifting: lleva kg, cuenta como básico, en día rojo solo técnica. Main: kg, básico, ámbar −1 serie, rojo se salta. Jump: sin kg, suma contactos; si tiene contactos, ámbar −1 serie; rojo se salta. Power: kg, rojo se salta. Accessory: kg."],
    ["Nombres", "Usa siempre el mismo nombre para el mismo ejercicio: el historial (Last time), el ⇄ Swap y los 1RM siguen al nombre, también entre programas."],
    ["Lifts", "Los 1RM que sigue la app (clave corta, p. ej. squat). Solo suben: con tus series de los ejercicios de Counts from o a mano en Settings. Las claves se mantienen entre programas. En Variants (opcional) pon las variantes del levantamiento (mancuernas, inclinado, front squat…): no cambian el 1RM, pero el agente las lee como la misma familia."],
    ["Standards", "Opcional: estándares de fuerza como × peso corporal (Goal × BW), con repeticiones y los 1RM que cuentan."],
    ["Conditioning / Protocols", "Opcional: la sesión de acondicionamiento de cada semana y los protocolos por código."],
    ["Guide", "Opcional: textos de la guía por sección (Rules, Session order, Mat fit, Accessories, Weightlifting, Conditioning)."],
  ];
  for (const [a, b] of lines) {
    const r = ws.addRow([a, b]);
    r.getCell(1).font = { bold: true };
    r.alignment = { vertical: "top", wrapText: true };
  }
}
