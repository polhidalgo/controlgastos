// GET /api/program/export → the program in use in the standard .xlsx format with its progress
// (Progression, Set log, Session log). ?id=… → another program (finished or draft). ?blank=1 → an empty template.
import { getActiveProgram, getProgram } from "@/lib/active-program";
import { buildProgression } from "@/lib/program-format/progression";
import { buildWorkbook } from "@/lib/program-format/xlsx-write";
import { todayISO } from "@/lib/dates";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const blank = params.get("blank") === "1";
  const id = params.get("id");
  if (id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return new Response("Program not found.", { status: 404 });
  try {
    const program = id ? await getProgram(id) : await getActiveProgram();
    if (!program) return new Response("Program not found.", { status: 404 });
    const wb = buildWorkbook(blank ? null : program.def, blank ? null : await buildProgression(program));
    const body = await wb.xlsx.writeBuffer();
    const label = id ? ` - ${program.name.replace(/[^\p{L}\p{N} ._-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60)}` : "";
    const name = blank ? "SC program template.xlsx" : `SC program and progress${label} ${todayISO()}.xlsx`;
    return new Response(body, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[program export]", err);
    return new Response("Couldn't build the file right now.", { status: 500 });
  }
}
