// GET /api/program/export → the program in the standard .xlsx format with its progress
// (Progression, Set log, Session log). ?blank=1 → an empty template for writing the next program.
import { currentProgramDefinition } from "@/lib/program-format/current";
import { buildProgression } from "@/lib/program-format/progression";
import { buildWorkbook } from "@/lib/program-format/xlsx-write";
import { todayISO } from "@/lib/dates";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const blank = new URL(req.url).searchParams.get("blank") === "1";
  try {
    const def = currentProgramDefinition();
    const wb = buildWorkbook(blank ? null : def, blank ? null : await buildProgression(def));
    const body = await wb.xlsx.writeBuffer();
    const name = blank ? "SC program template.xlsx" : `SC program and progress ${todayISO()}.xlsx`;
    return new Response(body, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[program export]", err);
    return new Response("Couldn't build the file right now.", { status: 500 });
  }
}
