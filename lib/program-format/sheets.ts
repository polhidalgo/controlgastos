// Sheet and column layout of the .xlsx template, shared by the writer and the reader.
// Headers are English (like the app); the reader also accepts the Spanish aliases.

export type Col = {
  key: string;
  header: string;
  aliases?: string[];
  width: number;
  help: string;
  required?: boolean;
};
export type SheetSpec = { name: string; aliases?: string[]; cols: Col[]; help: string };

export const PROGRAM_FIELDS: {
  key: "formatVersion" | "name" | "description" | "weeks" | "coachContext" | "method" | "standardsBy";
  label: string;
  aliases: string[];
  help: string;
}[] = [
  { key: "formatVersion", label: "Format version", aliases: ["Versión del formato"], help: "Leave 1." },
  { key: "name", label: "Name", aliases: ["Nombre"], help: "Program name, shown in the app." },
  { key: "description", label: "Description", aliases: ["Descripción"], help: "One line shown at the top of the Guide." },
  { key: "weeks", label: "Weeks", aliases: ["Semanas"], help: "Number of weeks (1–52)." },
  {
    key: "coachContext",
    label: "Coach context",
    aliases: ["Contexto para el agente", "Contexto"],
    help: "What the weekly-review agent must know: athlete, sport, method, schedule, phases and the program's rules.",
  },
  { key: "method", label: "Method", aliases: ["Método"], help: "Optional credit, e.g. Charles Allan Price's method (login screen)." },
  { key: "standardsBy", label: "Standards by", aliases: ["Estándares de"], help: "Optional: whose standards, e.g. Charles (shown as \"Charles' standards\")." },
];

export const SHEETS: Record<
  "sessions" | "schedule" | "phases" | "weeks" | "exercises" | "lifts" | "standards" | "conditioning" | "protocols" | "guide",
  SheetSpec
> = {
  sessions: {
    name: "Sessions",
    aliases: ["Sesiones"],
    help: "One row per strength session of the week (2–7). The code is what Exercises and Schedule use.",
    cols: [
      { key: "code", header: "Code", aliases: ["Código"], width: 8, help: "Short code: A, B, C, D… or Upper1 (letters/digits).", required: true },
      { key: "name", header: "Name", aliases: ["Nombre"], width: 14, help: "e.g. Day A." },
      { key: "focus", header: "Focus", aliases: ["Foco", "Contenido"], width: 70, help: "What the session trains." },
      { key: "duration", header: "Duration", aliases: ["Duración"], width: 12, help: "e.g. 60–70 min." },
    ],
  },
  schedule: {
    name: "Schedule",
    aliases: ["Calendario", "Semana tipo"],
    help: "What a normal week looks like, Monday to Sunday (7 rows).",
    cols: [
      { key: "day", header: "Day", aliases: ["Día"], width: 7, help: "Mon … Sun.", required: true },
      { key: "plan", header: "Plan", aliases: ["Plan"], width: 28, help: "Session, Mat, Mat + optional conditioning, Conditioning or Rest.", required: true },
      { key: "session", header: "Session", aliases: ["Sesión"], width: 10, help: "Session code when Plan is Session." },
      { key: "note", header: "Note", aliases: ["Nota"], width: 40, help: "Shown in the week template." },
      { key: "duration", header: "Duration", aliases: ["Duración"], width: 12, help: "e.g. 20–45 min." },
    ],
  },
  phases: {
    name: "Phases",
    aliases: ["Mesociclos", "Fases"],
    help: "Mesocycles / blocks, in order, covering every week.",
    cols: [
      { key: "name", header: "Phase", aliases: ["Fase", "Mesociclo"], width: 24, help: "e.g. M1 · Base strength.", required: true },
      { key: "fromWeek", header: "From week", aliases: ["Desde semana"], width: 11, help: "First week.", required: true },
      { key: "toWeek", header: "To week", aliases: ["Hasta semana"], width: 10, help: "Last week.", required: true },
      { key: "goal", header: "Goal", aliases: ["Objetivo"], width: 50, help: "What the phase is for." },
      { key: "mainLifts", header: "Main lifts", aliases: ["Básicos"], width: 36, help: "Optional summary." },
      { key: "weightlifting", header: "Weightlifting", aliases: ["Halterofilia"], width: 36, help: "Optional summary." },
      { key: "plyometrics", header: "Plyometrics", aliases: ["Pliometría"], width: 36, help: "Optional summary." },
      { key: "conditioning", header: "Conditioning", aliases: ["Acondicionamiento"], width: 24, help: "Optional summary." },
    ],
  },
  weeks: {
    name: "Weeks",
    aliases: ["Semanas"],
    help: "Optional note per week (e.g. drop-jump height, deload, test week).",
    cols: [
      { key: "week", header: "Week", aliases: ["Semana"], width: 8, help: "Week number.", required: true },
      { key: "note", header: "Note", aliases: ["Nota"], width: 40, help: "Shown on the Program page." },
    ],
  },
  exercises: {
    name: "Exercises",
    aliases: ["Ejercicios", "Programa"],
    help: "One row per exercise per session per week. Week accepts a range (1-3) or a list (1,2,5) to repeat a row.",
    cols: [
      { key: "week", header: "Week", aliases: ["Semana"], width: 7, help: "Week number, range 1-3 or list 1,2,5.", required: true },
      { key: "session", header: "Session", aliases: ["Sesión", "Día"], width: 8, help: "Session code from Sessions.", required: true },
      { key: "order", header: "Order", aliases: ["Orden"], width: 7, help: "1, 2, 3… Same number + letter (4a, 4b) = superset.", required: true },
      { key: "block", header: "Block", aliases: ["Bloque"], width: 22, help: "Group shown in the session (e.g. Main strength)." },
      { key: "type", header: "Type", aliases: ["Tipo"], width: 13, help: "Warm-up, Weightlifting, Main, Jump, Power or Accessory.", required: true },
      { key: "name", header: "Exercise", aliases: ["Ejercicio"], width: 40, help: "Exercise name. Keep names identical across weeks and programs.", required: true },
      { key: "setsLabel", header: "Sets", aliases: ["Series"], width: 6, help: "4, or 1+3.", required: true },
      { key: "reps", header: "Reps", aliases: ["Reps / tiempo", "Repeticiones"], width: 14, help: "6, 8/side, 1+1+1, 30 s…" },
      { key: "intensity", header: "Intensity", aliases: ["Intensidad"], width: 22, help: "RPE 7, Technique, Max intent…" },
      { key: "pct", header: "% 1RM", aliases: ["%1RM", "Porcentaje"], width: 8, help: "80% or 0.8 — needs 1RM lift." },
      { key: "lift", header: "1RM lift", aliases: ["Ref. 1RM", "1RM"], width: 12, help: "Lift key from Lifts (for the % target)." },
      { key: "rest", header: "Rest", aliases: ["Descanso"], width: 22, help: "2 min, 90 s–2 min…" },
      { key: "notes", header: "Notes", aliases: ["Notas"], width: 40, help: "Cue shown under the exercise." },
      { key: "video", header: "Video", aliases: ["Vídeo"], width: 40, help: "YouTube link." },
      { key: "contactsPerSet", header: "Contacts/set", aliases: ["Contactos por serie", "Contactos"], width: 12, help: "Jumps: lower-body ground contacts per set." },
    ],
  },
  lifts: {
    name: "Lifts",
    aliases: ["1RM", "Levantamientos"],
    help: "The 1RMs the app tracks. They only go up: from your sets (the exercises listed) or typed in Settings.",
    cols: [
      { key: "key", header: "Key", aliases: ["Clave"], width: 12, help: "Short id: squat, bench, pullUp… Kept across programs.", required: true },
      { key: "name", header: "Name", aliases: ["Nombre"], width: 24, help: "Shown in Settings and Progress.", required: true },
      { key: "short", header: "Short name", aliases: ["Nombre corto"], width: 20, help: "Used in sentences (\"new bench 1RM\")." },
      { key: "unit", header: "Unit", aliases: ["Unidad"], width: 9, help: "kg, +kg (added load) or kg/hand.", required: true },
      { key: "kind", header: "Kind", aliases: ["Tipo"], width: 14, help: "strength, weightlifting (reps only) or bodyweight (pull-ups, dips).", required: true },
      { key: "exercises", header: "Counts from", aliases: ["Ejercicios que cuentan"], width: 60, help: "Exercise names, one per line or separated by ;", required: true },
      {
        key: "related",
        header: "Variants",
        aliases: ["Related exercises", "Variantes", "Ejercicios relacionados"],
        width: 60,
        help: "Optional. Variants that train this lift but don't set its 1RM (DB bench, incline, front squat…). The weekly review reads them as the same family. One per line or separated by ;",
      },
    ],
  },
  standards: {
    name: "Standards",
    aliases: ["Estándares"],
    help: "Optional strength standards (goals, not requirements), as × bodyweight.",
    cols: [
      { key: "label", header: "Standard", aliases: ["Estándar"], width: 26, help: "e.g. Back squat.", required: true },
      { key: "target", header: "Target", aliases: ["Objetivo"], width: 26, help: "Text shown, e.g. 2 × bodyweight." },
      { key: "goal", header: "Goal × BW", aliases: ["Objetivo × PC"], width: 10, help: "Number used for the %.", required: true },
      { key: "rangeFrom", header: "Range from × BW", aliases: ["Rango desde × PC"], width: 15, help: "Optional range shown." },
      { key: "rangeTo", header: "Range to × BW", aliases: ["Rango hasta × PC"], width: 14, help: "Optional range shown." },
      { key: "reps", header: "Reps", aliases: ["Reps"], width: 6, help: "1 for a 1RM, 5 for ×5…" },
      { key: "lifts", header: "Lifts", aliases: ["Levantamientos"], width: 24, help: "Lift keys; the best one counts (separate with ;)", required: true },
    ],
  },
  conditioning: {
    name: "Conditioning",
    aliases: ["Acondicionamiento"],
    help: "Optional: the conditioning session of each week.",
    cols: [
      { key: "week", header: "Week", aliases: ["Semana"], width: 7, help: "Week number.", required: true },
      { key: "system", header: "Energy system", aliases: ["Sistema energético"], width: 18, help: "e.g. Aerobic base." },
      { key: "main", header: "Main session", aliases: ["Sesión obligatoria"], width: 48, help: "Protocol code · description.", required: true },
      { key: "alternative", header: "Alternative", aliases: ["Alternativa"], width: 40, help: "Same energy system." },
      { key: "optional", header: "Optional session", aliases: ["Sesión opcional"], width: 24, help: "Extra, only if the mat week allows." },
      { key: "video", header: "Video", aliases: ["Vídeo"], width: 40, help: "YouTube link." },
    ],
  },
  protocols: {
    name: "Protocols",
    aliases: ["Protocolos"],
    help: "Optional: conditioning protocols referenced by code.",
    cols: [
      { key: "code", header: "Code", aliases: ["Código"], width: 7, help: "A1, G2…", required: true },
      { key: "system", header: "Energy system", aliases: ["Sistema energético"], width: 16, help: "" },
      { key: "name", header: "Name", aliases: ["Nombre"], width: 26, help: "", required: true },
      { key: "work", header: "Work", aliases: ["Trabajo"], width: 18, help: "" },
      { key: "rest", header: "Rest", aliases: ["Descanso"], width: 22, help: "" },
      { key: "sets", header: "Sets", aliases: ["Series"], width: 24, help: "" },
      { key: "intensity", header: "Intensity", aliases: ["Intensidad"], width: 18, help: "" },
      { key: "equipment", header: "Equipment", aliases: ["Material"], width: 26, help: "" },
      { key: "purpose", header: "Purpose", aliases: ["Para qué"], width: 36, help: "" },
      { key: "video", header: "Video", aliases: ["Vídeo"], width: 40, help: "" },
    ],
  },
  guide: {
    name: "Guide",
    aliases: ["Guía"],
    help: "Optional texts for the Guide page.",
    cols: [
      { key: "section", header: "Section", aliases: ["Sección"], width: 16, help: "Rules, Session order, Mat fit, Accessories, Weightlifting or Conditioning.", required: true },
      { key: "title", header: "Title", aliases: ["Título"], width: 30, help: "" },
      { key: "text", header: "Text", aliases: ["Texto"], width: 90, help: "", required: true },
      { key: "video", header: "Video", aliases: ["Vídeo"], width: 40, help: "" },
    ],
  },
};

/** Sheets the app writes on export and ignores on import. */
export const OUTPUT_SHEETS = { progression: "Progression", setLog: "Set log", sessionLog: "Session log" } as const;
export const INFO_SHEETS = { instructions: "Instructions", program: "Program", lists: "Lists" } as const;

/** "Reps / tiempo" → "repstiempo"; accents and symbols dropped so headers match loosely. */
export const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9%]/g, "");
