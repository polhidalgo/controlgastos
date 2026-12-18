// Checks the standard program format: `npx tsx scripts/program-format.test.ts [out.xlsx]`.
// 1. Round trip: the current program → .xlsx → read back is identical.
// 2. The format carries everything the app derives today (contacts, schedule, types, standards).
// 3. Broken files are refused with the right sheet/row; Spanish headers and week ranges are read.
import { writeFileSync } from "node:fs";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { currentProgramDefinition } from "../lib/program-format/current";
import { buildWorkbook } from "../lib/program-format/xlsx-write";
import { parseProgramWorkbook, type Issue } from "../lib/program-format/xlsx-read";
import { standardResults } from "../lib/program-format/standards";
import { exerciseKey, type ProgramDefinition } from "../lib/program-format/definition";
import * as legacy from "../lib/program";
import { EXERCISES, WEEKS, adjustForReadiness, isMainLift, tracksLoad } from "../lib/program";
import * as model from "../lib/program-model";
import { ProgramModel } from "../lib/program-model";

// The week the app had before programs were importable (Mon A, Tue mat, Wed B, Thu mat + optional, Fri C, Sat cond, Sun rest).
const LEGACY_PLAN = [
  { type: "strength", day: "A" },
  { type: "mat", optionalConditioning: false },
  { type: "strength", day: "B" },
  { type: "mat", optionalConditioning: true },
  { type: "strength", day: "C" },
  { type: "conditioning" },
  { type: "rest" },
];
// Standards card values from the code before programs were importable (lib/one-rm standardsProgress), for these samples.
const STANDARD_SAMPLES = [
  { oneRms: { squat: 120, deadlift: 150, bench: 100, pullUp: 43, bss: 40, hangClean: null, powerClean: null }, bw: 79 },
  { oneRms: { squat: 160, deadlift: 170, bench: 113, pullUp: 20, bss: 46, hangClean: 74.5, powerClean: 85 }, bw: 80 },
  { oneRms: { squat: null, deadlift: 101.5, bench: null, pullUp: null, bss: null, hangClean: 60, powerClean: null }, bw: null },
];
const LEGACY_STANDARDS = [[[76,"1RM 120 kg","158 kg"],[95,"1RM 150 kg","158 kg"],[84,"1RM 100 kg","118.5 kg"],[65,"≈ +25.5 kg × 5","+39.5 kg × 5"],[80,"≈ 31.5 kg/hand × 8","31.5–39.5 kg/hand × 8"],[null,null,"79–118.5 kg"]],[[100,"1RM 160 kg","160 kg"],[106,"1RM 170 kg","160 kg"],[94,"1RM 113 kg","120 kg"],[14,"≈ +5.5 kg × 5","+40 kg × 5"],[90,"≈ 36 kg/hand × 8","32–40 kg/hand × 8"],[106,"1RM 85 kg","80–120 kg"]],[[null,null,null],[null,"1RM 101.5 kg",null],[null,null,null],[null,null,null],[null,null,null],[null,"1RM 60 kg",null]]];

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
    const p = LEGACY_PLAN[i];
    return p.type === "strength"
      ? d.plan === "Session" && d.session === p.day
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
    amber: e.type === "Main" || (e.type === "Jump" && e.contactsPerSet > 0),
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
  check("Types reproduce load / main-lift / traffic-light rules exactly", diffs.length === 0, diffs.slice(0, 3).join(" | "));

  // Standards from the sheets = the app's standards card
  const stOk = STANDARD_SAMPLES.every(({ oneRms, bw }, i) => {
    const a = LEGACY_STANDARDS[i];
    const b = standardResults(def.standards, def.lifts, oneRms, bw).map((s) => [s.pct, s.mineText, s.goalText]);
    const d = firstDiff(a, b);
    if (d) console.log("     ", d);
    return !d;
  });
  check("Standards from the Standards/Lifts sheets equal the app's card", stOk);

  // 2b. The program model built from the definition behaves like the old fixed code, week by week.
  const pm = new ProgramModel("00000000-0000-0000-0000-000000000001", def, "2026-12-14", "active");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const strip = (e: any) =>
    [e.key, e.week, e.day, e.order, e.block, e.name, e.sets, e.setsLabel, e.reps, e.intensity, e.pct, e.ref, e.rest, e.notes, e.video, e.contactsPerSet];
  const modelDiffs: string[] = [];
  const rms = { squat: 140, deadlift: 180, bench: 100, hangSnatch: 60, hangClean: 80, powerClean: 85, pullUp: 30, bss: 36 };
  for (let w = 1; w <= 8; w++) {
    const lm = legacy.getWeekMeta(w)!;
    const nm = pm.weekMeta(w)!;
    if (lm.meso !== nm.meso || lm.contacts.total !== nm.contacts.total) modelDiffs.push(`week ${w} meta`);
    if (pm.conditioningWeek(w)?.system !== legacy.getConditioningWeek(w)?.system) modelDiffs.push(`week ${w} conditioning`);
    for (const d of ["A", "B", "C"] as const) {
      const a = legacy.getDayExercises(w, d);
      const b = pm.dayExercises(w, d);
      const x = firstDiff(a.map(strip), b.map(strip));
      if (x) modelDiffs.push(`W${w}${d} exercises ${x}`);
      if (legacy.plannedContacts(w, d) !== pm.plannedContacts(w, d)) modelDiffs.push(`W${w}${d} contacts`);
      if (lm.contacts[d] !== nm.contacts[d]) modelDiffs.push(`W${w}${d} meta contacts`);
      for (const r of ["green", "amber", "red"] as const) {
        const la = a.map((e) => legacy.adjustForReadiness(e, r));
        const nb = b.map((e) => model.adjustForReadiness(e, r));
        const y = firstDiff(la.map((v) => [v.sets, v.skipped, v.note ?? null]), nb.map((v) => [v.sets, v.skipped, v.note ?? null]));
        if (y) modelDiffs.push(`W${w}${d} ${r} ${y}`);
      }
      a.forEach((e, i) => {
        const n = b[i];
        if (legacy.tracksLoad(e) !== model.tracksLoad(n)) modelDiffs.push(`${e.key} tracksLoad`);
        if (legacy.isMainLift(e) !== model.isMainLift(n)) modelDiffs.push(`${e.key} isMainLift`);
        if ((e.block === legacy.WARMUP_BLOCK) !== model.isWarmup(n)) modelDiffs.push(`${e.key} warm-up`);
        if (legacy.restSeconds(e.rest) !== model.restSeconds(n.rest)) modelDiffs.push(`${e.key} rest`);
        if (legacy.targetLoad(e, rms) !== model.targetLoad(n, rms)) modelDiffs.push(`${e.key} target`);
      });
      const lg = legacy.groupBySuperset(a).map((g) => `${g.group}/${g.block}:${g.items.map((e) => e.key).join("+")}`).join(" ");
      const ng = model.groupBySuperset(b).map((g) => `${g.group}/${g.block}:${g.items.map((e) => e.key).join("+")}`).join(" ");
      if (lg !== ng) modelDiffs.push(`W${w}${d} supersets`);
      if (pm.session(d)?.focus !== legacy.DAY_INFO[d].focus || pm.session(d)?.weekday !== legacy.DAY_INFO[d].weekday) modelDiffs.push(`${d} info`);
    }
  }
  LEGACY_PLAN.forEach((p, i) => {
    const x = firstDiff(p, pm.planForOffset(i));
    if (x) modelDiffs.push(`plan offset ${i}: ${x}`);
  });
  if (firstDiff(legacy.exerciseCatalog(), pm.catalog().map(({contactsPerSet, ...entry}) => entry))) modelDiffs.push("swap catalog");
  for (const e of EXERCISES) if (pm.exerciseByKey(e.key)?.name !== e.name) modelDiffs.push(`${e.key} by key`);
  if (pm.weeks !== 8 || pm.codes.join() !== "A,B,C" || !pm.hasContacts || !pm.hasConditioning || pm.conditioningOffset !== 5) modelDiffs.push("shape");
  check("Program model reproduces the old fixed program (exercises, contacts, traffic light, targets, week)", modelDiffs.length === 0, modelDiffs.slice(0, 4).join(" | "));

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

  // 3d. Files saved by other apps: absolute part paths, prefixed XML, inline strings, notes stored elsewhere.
  //     (ExcelJS's own reader crashed on notes saved by Python/openpyxl; the reader only needs cell values.)
  const zip = await JSZip.loadAsync(buf);
  const relsPath = "xl/_rels/workbook.xml.rels";
  zip.file(relsPath, (await zip.file(relsPath)!.async("string")).replace(/Target="(?!\/)([^"]+)"/g, 'Target="/xl/$1"'));
  for (const f of Object.keys(zip.files).filter((n) => /^xl\/worksheets\/_rels\/.+\.rels$/.test(n))) {
    zip.file(f, (await zip.file(f)!.async("string")).replace(/Target="\.\.\/([^"]+)"/g, 'Target="/xl/$1"'));
  }
  // Every shared string written inline instead, the way some apps save.
  const sst = [...(await zip.file("xl/sharedStrings.xml")!.async("string")).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => m[1]);
  for (const f of Object.keys(zip.files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))) {
    const x = (await zip.file(f)!.async("string")).replace(/<c ([^>]*?)t="s"([^>]*)><v>(\d+)<\/v><\/c>/g, (_m, a, b, i) => `<c ${a}t="inlineStr"${b}><is>${sst[Number(i)]}</is></c>`);
    zip.file(f, x);
  }
  const sheet1 = await zip.file("xl/worksheets/sheet7.xml")!.async("string");
  const wbRels = await zip.file(relsPath)!.async("string");
  if (!sheet1.includes('t="inlineStr"') || !wbRels.includes('Target="/xl/worksheets/')) throw new Error("foreign-file fixture didn't change the file");
  const foreign = await zip.generateAsync({ type: "uint8array" });
  const rf = await parseProgramWorkbook(foreign);
  check("A file saved by another app (absolute paths, inline strings, notes) reads the same", JSON.stringify(rf.program) === JSON.stringify(def), rf.issues.slice(0, 2).map((i) => i.message).join(" | "));

  // 3c. Blank template: readable, says what's missing
  const oversized = structuredClone(def);
  oversized.exercises[0].setsLabel = "21";
  oversized.exercises[0].sets = 21;
  const invalid = await parseProgramWorkbook(await toBuffer(buildWorkbook(oversized, null)));
  check("Programs cannot prescribe more sets than the logger accepts", !invalid.program && invalid.issues.some(i=>i.message.includes("Maximum 20 sets")));
  const duplicate = structuredClone(def);
  duplicate.schedule[1].plan = "Session";
  duplicate.schedule[1].session = duplicate.schedule[0].session;
  duplicate.lifts[1].exercises.push(duplicate.lifts[0].exercises[0]);
  const ambiguous = await parseProgramWorkbook(await toBuffer(buildWorkbook(duplicate,null)));
  check("A second day for one session and a second max for one lift are rejected",
    !ambiguous.program && ambiguous.issues.some(i=>i.message.includes("already has a day")) &&
    ambiguous.issues.some(i=>i.level==="error" && i.sheet==="Lifts"), ambiguous.issues.filter(i=>i.level==="error").map(issueText).join(" | "));
  const sparse=await JSZip.loadAsync(buf);
  const sheet=sparse.file("xl/worksheets/sheet1.xml")!;
  sparse.file(sheet.name,(await sheet.async("string")).replace('<row r="1"','<row r="999999"'));
  const large=await parseProgramWorkbook(await sparse.generateAsync({type:"uint8array"}));
  check("Unbounded sparse worksheet is refused", !large.program && large.issues.some(i=>i.message.includes("too large")));
  const blank = await parseProgramWorkbook(await toBuffer(buildWorkbook(null, null)));
  check("Blank template parses and asks for name/weeks/sessions", !blank.program && blank.issues.some((i) => i.message.includes("Name is empty")), blank.issues.slice(0, 3).map(issueText).join(" | "));

  console.log(failed ? `\n${failed} FAILED` : "\nALL PASS");
  process.exit(failed ? 1 : 0);
}

void main();
