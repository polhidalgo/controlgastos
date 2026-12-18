import { NextResponse } from "next/server";
import { BATCH_SIZE } from "@/lib/sync-protocol";
import { applyOps } from "@/lib/sync";

export const dynamic = "force-dynamic";

/** Offline queue from the session logger (behind the passcode cookie, like the rest of the app). */
export async function POST(req: Request) {
  let body: { protocol?: unknown; ops?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  // Old clients must retain their queue for recovery instead of assuming a new-format response means success.
  if (body?.protocol !== 2) return NextResponse.json({ ok: false, error: "Reload to review older changes" }, { status: 409 });
  if (!Array.isArray(body.ops) || body.ops.length > BATCH_SIZE) {
    return NextResponse.json({ ok: false, error: "Expected { ops: [...] }" }, { status: 400 });
  }
  try {
    return NextResponse.json({ ok: true, ...(await applyOps(body.ops)) });
  } catch (e) {
    console.error("sync failed", (e as { cause?: { code?: string } })?.cause?.code ?? "transport");
    return NextResponse.json({ ok: false, error: "Couldn't save right now" }, { status: 503 });
  }
}
