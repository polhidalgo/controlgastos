// Checks the standard program format: `npx tsx scripts/program-format.test.ts [out.xlsx]`.
// 1. Round trip: the current program → .xlsx → read back is identical.
// 2. The format carries everything the app derives today (contacts, schedule, types, standards).
// 3. Broken files are refused with the right sheet/row; Spanish headers and week ranges are read.
import { writeFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { currentProgramDefinition } from "../lib/program-format/current";
import { buildWorkbook } from "../lib/program-format/xlsx-write";
import { parseProgramWorkbook, type Issue } from "../lib/program-format/xlsx-read";
import { standardResults } from "../lib/program-format/standards";
import { exerciseKey, type ProgramDefinition } from "../lib/program-format/definition";
import { EXERCISES, WEEKS, adjustForReadiness, isMainLift, tracksLoad } from "../lib/program";
import { DAY_OFFSET, planForOffset } from "../lib/dates";
import { standardsProgress } from "../lib/one-rm";

let failed = 0;
const check = (name: string, ok: boolean, info = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${info ? `  [${info}]` : ""}`);
};
const toBuffer = async (wb: ExcelJS.Workbook) => new Uint8Array(await wb.xlsx.writeBuffer());
const issueText = (i: Issue) => `${i.level} ${i.sheet}${i.row ? `!${i.row}` : ""}${i.column ? ` ${i.column}` : ""}: ${i.message}`;

function firstDiff(a: unknown, b: unknown, path = "$"): string | null {
  if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) return `${path}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return `${path}.length: ${a.length} ≠ ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const d = firstDiff(a[i], b[i], `${path}[${i}]`);
      if (d) return d;
    }
    return null;
  }
  if (a && b && typeof a === "object") {
    const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
    for (const k of keys) {
      const d = firstDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
      if (d) return d;
    }
    return null;
  }
  return a === b ? null : `${path}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;
}

async function main() {
  const def = currentProgramDefinition();

  // 1. Round trip
  const wb = buildWorkbook(def, null);
  const buf = await toBuffer(wb);
  if (process.argv[2]) writeFileSync(process.argv[2], buf);
  const back = await parseProgramWorkbook(buf);
  const errors = back.issues.filter((i) => i.level === "error");
  check("Current program exports and reads back without errors", !!back.program && errors.length === 0, errors.slice(0, 3).map(issueText).join(" | "));
  const warnings = back.issues.filter((i) => i.level === "warning");
  console.log(`     warnings: ${warnings.length ? warnings.map(issueText).join(" | ") : "none"}`);
  const diff = back.program ? firstDiff(def, back.program) : "no program";
  check("Round trip is identical (392 exercises, sessions, schedule, phases, lifts, standards, guide…)", diff === null, diff ?? `${def.exercises.length} exercises`);

  // 2. Same information the app uses today
  const contactsOk = WEEKS.every((w) =>
    (["A", "B", "C"] as const).every(
      (d) => def.exercises.filter((e) => e.week === w.week && e.session === d).reduce((s, e) => s + e.sets * e.contactsPerSet, 0) === w.contacts[d],
    ),
  );
  check("Jump contacts per week/day equal the app's", contactsOk);
  const scheduleOk = def.schedule.every((d, i) => {
    const p = planForOffset(i);
    return p.type === "strength"
      ? d.plan === "Session" && d.session === p.day && DAY_OFFSET[p.day] === i
      : p.type === "mat"
        ? d.plan === (p.optionalConditioning ? "Mat + optional conditioning" : "Mat")
        : p.type === "conditioning"
          ? d.plan === "Conditioning"
          : d.plan === "Rest";
  });
  check("Schedule matches the app's week (Mon A, Tue mat, Wed B, Thu mat+cond, Fri C, Sat cond, Sun rest)", scheduleOk);
  const keysOk = def.exercises.every((e, i) => exerciseKey(e) === EXERCISES[i].key);
  check("Exercise keys (w1-A-6…) are the same, so logged sets stay attached", keysOk);

  // Types reproduce the app's block rules
  const T = (e: ProgramDefinition["exercises"][number]) => ({
    load: e.type !== "Warm-up" && e.type !== "Jump",
    main: e.type === "Main" || e.type === "Weightlifting",
    amber: e.type === "Main" || e.type === "Jump",
    redSkip: e.type === "Main" || e.type === "Jump" || e.type === "Power",
  });
  const diffs: string[] = [];
  def.exercises.forEach((e, i) => {
    const ex = EXERCISES[i];
    const t = T(e);
    const amberApp = adjustForReadiness(ex, "amber").sets !== ex.sets || (ex.sets === 1 && !!adjustForReadiness(ex, "amber").note);
    const app = { load: tracksLoad(ex), main: isMainLift(ex), amber: amberApp, redSkip: adjustForReadiness(ex, "red").skipped };
    for (const k of Object.keys(t) as (keyof typeof t)[]) if (t[k] !== app[k]) diffs.push(`${ex.key} ${ex.block} ${k}: type ${t[k]} / app ${app[k]}`);
  });
  const onlyUpperBody = diffs.every((d) => d.includes("Upper-body contrast") && d.includes("amber"));
  check("Types reproduce load / main-lift / traffic-light rules", onlyUpperBody, diffs.length ? `${diffs.length} differences, all "Upper-body contrast amber": ${onlyUpperBody}` : "identical");

  // Standards from the sheets = the app's standards card
  const samples = [
    { oneRms: { squat: 120, deadlift: 150, bench: 100, pullUp: 43, bss: 40, hangClean: null, powerClean: null }, bw: 79 },
    { oneRms: { squat: 160, deadlift: 170, bench: 113, pullUp: 20, bss: 46, hangClean: 74.5, powerClean: 85 }, bw: 80 },
  ];
  const stOk = samples.every(({ oneRms, bw }) => {
    const a = standardsProgress(oneRms, bw).map((s) => [s.pct, s.mineText, s.goalText]);
    const b = standardResults(def.standards, def.lifts, oneRms, bw).map((s) => [s.pct, s.mineText, s.goalText]);
    const d = firstDiff(a, b);
    if (d) console.log("     ", d);
    return !d;
  });
  check("Standards from the Standards/Lifts sheets equal the app's card", stOk);

  // 3a. Broken file: refused with sheet, row and column
  const bad = buildWorkbook(def, null);
  const ex = bad.getWorksheet("Exercises")!;
  ex.getCell("B10").value = "Z"; // unknown session
  ex.getCell("A11").value = 12; // week out of range
  ex.getCell("K12").value = null; // % without 1RM lift (row 12 must have a %)
  ex.getCell("J12").value = 0.8;
  ex.getCell("C14").value = ex.getCell("C13").value; // duplicate order
  ex.getCell("E15").value = "Cardio"; // unknown type
  const r = await parseProgramWorkbook(await toBuffer(bad));
  const has = (sheet: string, row: number | undefined, text: string) => r.issues.some((i) => i.sheet === sheet && i.row === row && i.message.includes(text));
  check(
    "Broken file refused, each error with its sheet/row",
    !r.program && has("Exercises", 10, 'Session "Z"') && has("Exercises", 12, "needs a 1RM lift") && has("Exercises", 14, "already used") && has("Exercises", 15, 'Type "Cardio"') && has("Exercises", 11, 'Week "12"'),
    r.issues.filter((i) => i.level === "error").slice(0, 6).map(issueText).join(" | "),
  );

  // 3b. Spanish headers + week ranges + "80%" text + deleted optional sheets
  const es = buildWorkbook(def, null);
  const exs = es.getWorksheet("Exercises")!;
  const spanish = ["Semana", "Día", "Orden", "Bloque", "Tipo", "Ejercicio", "Series", "Reps / tiempo", "Intensidad", "% 1RM", "Ref. 1RM", "Descanso", "Notas", "Vídeo", "Contactos por serie"];
  spanish.forEach((h, i) => (exs.getRow(1).getCell(i + 1).value = h));
  es.getWorksheet("Program")!.getCell("A3").value = "Nombre";
  for (const n of ["Guide", "Protocols", "Weeks"]) es.removeWorksheet(es.getWorksheet(n)!.id);
  // collapse week 1–3 of one identical row into a range: keep W1's row 2 as "1-3"? Use a fresh small program instead:
  const small = buildWorkbook(
    {
      ...def,
      name: "Test 4-day",
      weeks: 4,
      sessions: [...def.sessions, { code: "D", name: "Day D", focus: "Upper", duration: "45 min" }],
      schedule: def.schedule.map((d) => (d.day === "Sun" ? { ...d, plan: "Session", session: "D" } : d)),
      phases: [{ ...def.phases[0], fromWeek: 1, toWeek: 4 }],
      weekNotes: [],
      exercises: [],
      conditioning: [],
    },
    null,
  );
  const se = small.getWorksheet("Exercises")!;
  se.addRow(["1-4", "D", 1, "Main", "Main", "Bench Press", 4, 5, "RPE 8", "80%", "bench", "2 min", "", "https://youtu.be/x", null]);
  se.addRow(["1,3", "A", 1, "Main", "Main", "Back Squat", "1+3", "3", "RPE 8", 0.75, "squat", "3 min", "", null, null]);
  for (const code of ["B", "C"]) for (let w = 1; w <= 4; w++) se.addRow([w, code, 1, "", "Accessory", "Row", 3, 10, "RPE 7", null, null, "", "", null, null]);
  se.addRow([2, "A", 1, "", "Accessory", "Row", 3, 10, "", null, null, "", "", null, null]);
  se.addRow([4, "A", 1, "", "Accessory", "Row", 3, 10, "", null, null, "", "", null, null]);
  const rs = await parseProgramWorkbook(await toBuffer(small));
  const p = rs.program;
  check(
    "Different program (4 weeks, 4 sessions incl. Sunday) reads: ranges 1-4 and 1,3, 80% text, 1+3 sets",
    !!p &&
      p.weeks === 4 &&
      p.sessions.length === 4 &&
      p.exercises.filter((e) => e.name === "Bench Press").map((e) => e.week).join() === "1,2,3,4" &&
      p.exercises.filter((e) => e.name === "Back Squat").map((e) => e.week).join() === "1,3" &&
      p.exercises.find((e) => e.name === "Bench Press")!.pct === 0.8 &&
      p.exercises.find((e) => e.name === "Back Squat")!.sets === 4,
    rs.issues.filter((i) => i.level === "error").slice(0, 4).map(issueText).join(" | "),
  );
  const rEs = await parseProgramWorkbook(await toBuffer(es));
  check("Spanish headers accepted; optional sheets can be removed", !!rEs.program && rEs.program.exercises.length === def.exercises.length, rEs.issues.filter((i) => i.level === "error").slice(0, 3).map(issueText).join(" | "));

  // 3c. Blank template: readable, says what's missing
  const blank = await parseProgramWorkbook(await toBuffer(buildWorkbook(null, null)));
  check("Blank template parses and asks for name/weeks/sessions", !blank.program && blank.issues.some((i) => i.message.includes("Name is empty")), blank.issues.slice(0, 3).map(issueText).join(" | "));

  console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
  process.exit(failed ? 1 : 0);
}

void main();
