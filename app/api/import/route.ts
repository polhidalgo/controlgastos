import { NextRequest, NextResponse } from "next/server";
import { AUTH_COOKIE, authToken } from "@/lib/auth";
import { FitImportError } from "@/lib/fit-import";
import { importWorkout, resolveTarget, type ImportOptions } from "@/lib/workout-import";

export const dynamic = "force-dynamic";

/**
 * POST a Zepp .fit export. Used by the iOS Shortcut "Import to S&C" (share sheet).
 * Auth: `Authorization: Bearer <IMPORT_TOKEN>` (or the app's login cookie).
 * Body: the raw file, or multipart/form-data with a `file` field.
 * Options (header, query or form field): type, rpe (1–10), target (mat | conditioning-main | conditioning-optional), notes.
 * type: a mat type (No-Gi, Gi…), or "Conditioning" / "Conditioning alt" / "Conditioning optional" so the
 * Shortcut can pick everything from one list.
 */
export async function POST(req: NextRequest) {
  if (!(await authorised(req))) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });

  let bytes: Uint8Array;
  const form = req.headers.get("content-type")?.includes("multipart/form-data") ? await req.formData() : null;
  if (form) {
    const file = form.get("file");
    if (!(file instanceof Blob)) return NextResponse.json({ ok: false, error: "Missing the file field" }, { status: 400 });
    bytes = new Uint8Array(await file.arrayBuffer());
  } else {
    bytes = new Uint8Array(await req.arrayBuffer());
  }
  if (bytes.length === 0) return NextResponse.json({ ok: false, error: "Empty body: send the .fit file" }, { status: 400 });

  const url = new URL(req.url);
  const opt = (name: string) => {
    const v = req.headers.get(`x-${name}`) ?? url.searchParams.get(name) ?? (form?.get(name) as string | null) ?? null;
    return v?.trim() ? v.trim() : null;
  };
  const rpe = opt("rpe");
  const options: ImportOptions = {
    ...resolveTarget(opt("target"), opt("type")),
    rpe: rpe ? Number(rpe.replace(",", ".")) : null,
    notes: opt("notes"),
  };

  try {
    const result = await importWorkout(bytes, options);
    console.log(`[import] ${result.action} ${result.kind} ${result.sessionId}: ${result.summary}`);
    const path = result.kind === "mat" ? `/mat?id=${result.sessionId}&imported=${result.action}` : `/conditioning/${result.week}`;
    return NextResponse.json({
      ok: true,
      action: result.action,
      message: `${result.action === "merged" ? "Merged" : result.action === "updated" ? "Updated" : "Saved"}: ${result.summary}`,
      url: new URL(path, url.origin).toString(),
    });
  } catch (err) {
    if (err instanceof FitImportError) return NextResponse.json({ ok: false, error: err.message }, { status: 400 });
    console.error("[import] failed:", err);
    return NextResponse.json({ ok: false, error: "The import failed on the server. Try again in a minute." }, { status: 500 });
  }
}

async function authorised(req: NextRequest) {
  const token = process.env.IMPORT_TOKEN;
  if (token && req.headers.get("authorization") === `Bearer ${token}`) return true;
  const passcode = process.env.APP_PASSCODE;
  if (!passcode) return true; // local dev without a passcode
  return req.cookies.get(AUTH_COOKIE)?.value === (await authToken(passcode));
}
