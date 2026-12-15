import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, authToken } from "@/lib/auth";

// Without APP_PASSCODE (local dev) the app is open.
export async function middleware(req: NextRequest) {
  const passcode = process.env.APP_PASSCODE;
  if (!passcode) return NextResponse.next();

  const cookie = req.cookies.get(AUTH_COOKIE)?.value;
  if (cookie && cookie === (await authToken(passcode))) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(req.nextUrl.pathname + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Public: login, the scheduled review (checks CRON_SECRET itself), the import API (checks IMPORT_TOKEN itself), static assets and PWA files (incl. the service worker).
  matcher: ["/((?!login|api/cron|api/import|art/|_next/static|_next/image|favicon.ico|icon|apple-touch-icon|manifest.webmanifest|sw.js).*)"],
};
