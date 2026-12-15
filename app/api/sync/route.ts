import { NextResponse } from "next/server";
import { applyOps } from "@/lib/sync";

export const dynamic = "force-dynamic";

/** Offline queue from the session logger (behind the passcode cookie, like the rest of the app). */
export async function POST(req: Request) {
  let body: { ops?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  if (!Array.isArray(body.ops) || body.ops.length > 1000) {
    return NextResponse.json({ ok: false, error: "Expected { ops: [...] }" }, { status: 400 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await applyOps(body.ops)) });
  } catch (e) {
    console.error("sync failed", e);
    return NextResponse.json({ ok: false, error: "Couldn't save right now" }, { status: 503 });
  }
}
