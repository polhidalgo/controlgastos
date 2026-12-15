// POST /api/program/import (multipart, field "file") → reads a program .xlsx in the standard format.
// Valid → saved as a draft to preview and activate: { ok: true, id, warnings }. Errors → { ok: false, issues }, nothing saved.
import { NextResponse } from "next/server";
import { importProgramFile, MAX_PROGRAM_FILE_BYTES } from "@/lib/program-admin";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ ok: false, issues: [{ level: "error", sheet: "File", message: "Choose an .xlsx file." }] }, { status: 400 });
    }
    if (file.size > MAX_PROGRAM_FILE_BYTES) {
      return NextResponse.json({ ok: false, issues: [{ level: "error", sheet: "File", message: "The file is larger than 4 MB." }] }, { status: 413 });
    }
    if (!/\.xlsx$/i.test(file.name)) {
      return NextResponse.json({ ok: false, issues: [{ level: "error", sheet: "File", message: "It must be an .xlsx file (Excel or Google Sheets → Download → .xlsx)." }] }, { status: 400 });
    }
    const result = await importProgramFile(new Uint8Array(await file.arrayBuffer()), file.name);
    return NextResponse.json(result, { status: result.ok ? 200 : 422 });
  } catch (err) {
    console.error("[program import]", err);
    return NextResponse.json({ ok: false, issues: [{ level: "error", sheet: "File", message: "Couldn't read that file. Is it an .xlsx made from the template?" }] }, { status: 400 });
  }
}
