// A small, forgiving .xlsx reader: sheet names and cell values, nothing else.
// The program file comes back from Excel, Google Sheets, LibreOffice, Numbers or a script, and each writes
// notes, styles, validations and paths a little differently. Full readers (ExcelJS) can crash on those parts,
// which a program import never needs, so this reads only the workbook, shared strings and sheet cells.
import JSZip from "jszip";

export type CellValue = string | number | boolean | null;

export type SheetRow = { number: number; values: Map<number, CellValue> };
export type Sheet = {
  name: string;
  /** Last row number that has any cell. */
  rowCount: number;
  /** Value of a cell (1-based row and column), null when empty. */
  cell: (row: number, col: number) => CellValue;
  /** Non-empty cells of a row, by column number. */
  row: (row: number) => Map<number, CellValue>;
  /** Rows that have cells, in order. */
  rows: () => SheetRow[];
  /** URL of an external hyperlink on a cell (a "Video" cell may show "▶ video" and link elsewhere). */
  link: (row: number, col: number) => string | null;
};

export class XlsxReadError extends Error {}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** XML text → string: entities, character references and Excel's _xHHHH_ escapes. */
export function decodeXmlText(s: string): string {
  return s
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/_x([0-9a-f]{4})_/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

const attr = (tag: string, name: string): string | null => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`));
  return m ? decodeXmlText(m[2] ?? m[3] ?? "") : null;
};
/** Text of every <t> inside, skipping phonetic runs (<rPh>). Tags may carry a namespace prefix. */
const textOf = (xml: string): string => {
  const noPhonetic = xml.replace(/<(\w+:)?rPh\b[\s\S]*?<\/(\w+:)?rPh>/g, "");
  let out = "";
  for (const m of noPhonetic.matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)) out += m[1];
  return decodeXmlText(out);
};

/** "C12" → column 3. */
const colOf = (ref: string): number => {
  let n = 0;
  for (const ch of ref.toUpperCase()) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n;
};
const rowOf = (ref: string): number => Number(ref.replace(/^[A-Za-z]+/, "")) || 0;

/** Resolves a relationship target against the folder of the part that points to it ("/xl/x.xml" is absolute). */
function resolvePath(fromPart: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const base = fromPart.includes("/") ? fromPart.slice(0, fromPart.lastIndexOf("/") + 1) : "";
  const parts = (base + target).split("/");
  const out: string[] = [];
  for (const p of parts) {
    if (p === "..") out.pop();
    else if (p !== "." && p !== "") out.push(p);
  }
  return out.join("/");
}

function relsOf(xml: string | null): Map<string, { type: string; target: string }> {
  const out = new Map<string, { type: string; target: string }>();
  if (!xml) return out;
  for (const m of xml.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id");
    const target = attr(m[0], "Target");
    if (id && target) out.set(id, { type: attr(m[0], "Type") ?? "", target });
  }
  return out;
}

function findPart(zip: JSZip, path: string): JSZip.JSZipObject | null {
  return zip.file(path) ?? zip.file(new RegExp(`^${path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"))[0] ?? null;
}
async function readPart(zip: JSZip, path: string): Promise<string | null> {
  const f = findPart(zip, path);
  return f ? f.async("string") : null;
}

function parseSheet(name: string, xml: string, shared: string[], rels: Map<string, { type: string; target: string }>): Sheet {
  const links = new Map<string, string>();
  for (const m of xml.matchAll(/<(?:\w+:)?hyperlink\b[^>]*>/g)) {
    const ref = attr(m[0], "ref");
    const rid = m[0].match(/\s\w+:id\s*=\s*("([^"]*)"|'([^']*)')/)?.slice(2).find((x) => x != null);
    const target = rid ? rels.get(rid)?.target : null;
    if (ref && target && /^https?:\/\//i.test(target)) links.set(ref.split(":")[0].toUpperCase().replace(/\$/g, ""), target);
  }
  const colName = (c: number) => {
    let s = "";
    for (let n = c; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };
  const cells = new Map<number, Map<number, CellValue>>();
  const data = xml.match(/<(?:\w+:)?sheetData\b[^>]*>([\s\S]*?)<\/(?:\w+:)?sheetData>/)?.[1] ?? "";
  let rowNo = 0;
  for (const rm of data.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const r = Number(attr(rm[1], "r"));
    rowNo = Number.isInteger(r) && r > 0 ? r : rowNo + 1;
    const body = rm[2] ?? "";
    let colNo = 0;
    const row = new Map<number, CellValue>();
    for (const cm of body.matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attr(cm[1], "r");
      colNo = ref ? colOf(ref) || colNo + 1 : colNo + 1;
      const inner = cm[2] ?? "";
      const t = attr(cm[1], "t") ?? "n";
      const v = inner.match(/<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/)?.[1];
      let value: CellValue = null;
      if (t === "s") value = v != null ? (shared[Number(v)] ?? null) : null;
      else if (t === "inlineStr") value = textOf(inner.match(/<(?:\w+:)?is\b[^>]*>([\s\S]*?)<\/(?:\w+:)?is>/)?.[1] ?? "");
      else if (t === "str" || t === "d") value = v != null ? decodeXmlText(v) : null;
      else if (t === "b") value = v != null ? v.trim() === "1" || v.trim().toLowerCase() === "true" : null;
      else if (t === "e") value = null;
      else if (v != null && v.trim() !== "") {
        const n = Number(v);
        value = Number.isFinite(n) ? n : decodeXmlText(v);
      }
      if (value !== null && value !== "") row.set(colNo, value);
    }
    if (row.size) cells.set(rowNo, row);
  }
  const rowNumbers = [...cells.keys()].sort((a, b) => a - b);
  return {
    name,
    rowCount: rowNumbers.length ? rowNumbers[rowNumbers.length - 1] : 0,
    cell: (r, c) => cells.get(r)?.get(c) ?? null,
    row: (r) => cells.get(r) ?? new Map(),
    rows: () => rowNumbers.map((n) => ({ number: n, values: cells.get(n)! })),
    link: (r, c) => links.get(`${colName(c)}${r}`) ?? null,
  };
}

/** Reads the sheets of an .xlsx file. Throws XlsxReadError when it isn't one. */
export async function readXlsx(data: ArrayBuffer | Uint8Array): Promise<Sheet[]> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(data);
  } catch {
    throw new XlsxReadError("not a zip");
  }
  // The workbook part: from the package relationships, else the usual place.
  const rootRels = relsOf(await readPart(zip, "_rels/.rels"));
  const officeDoc = [...rootRels.values()].find((r) => /\/officeDocument$/.test(r.type));
  const wbPath = officeDoc ? resolvePath("", officeDoc.target) : "xl/workbook.xml";
  const wbXml = await readPart(zip, wbPath);
  if (!wbXml) throw new XlsxReadError("no workbook");
  const wbRelsPath = resolvePath(wbPath, `_rels/${wbPath.split("/").pop()}.rels`);
  const wbRels = relsOf(await readPart(zip, wbRelsPath));

  const sharedRel = [...wbRels.values()].find((r) => /\/sharedStrings$/.test(r.type));
  const sharedXml = await readPart(zip, sharedRel ? resolvePath(wbPath, sharedRel.target) : resolvePath(wbPath, "sharedStrings.xml"));
  const shared = sharedXml ? [...sharedXml.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\b[^>]*\/>/g)].map((m) => textOf(m[1] ?? "")) : [];

  const sheets: Sheet[] = [];
  for (const m of wbXml.matchAll(/<(?:\w+:)?sheet\b[^>]*\/?>/g)) {
    const name = attr(m[0], "name");
    const rid = m[0].match(/\s[\w]+:id\s*=\s*("([^"]*)"|'([^']*)')/)?.slice(2).find((x) => x != null);
    if (!name || !rid) continue;
    const rel = wbRels.get(rid);
    if (!rel || !/\/worksheet$/.test(rel.type)) continue; // chart sheets and dialogs have no cells
    const sheetPath = resolvePath(wbPath, rel.target);
    const xml = await readPart(zip, sheetPath);
    if (!xml) continue;
    const sheetRels = xml.includes("hyperlink") ? relsOf(await readPart(zip, resolvePath(sheetPath, `_rels/${sheetPath.split("/").pop()}.rels`))) : new Map();
    sheets.push(parseSheet(name, xml, shared, sheetRels));
  }
  if (!sheets.length) throw new XlsxReadError("no sheets");
  return sheets;
}
