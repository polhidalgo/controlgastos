// Single-user passcode gate. The cookie holds a SHA-256 of the passcode, never the passcode itself.
export const AUTH_COOKIE = "sc_auth";

export async function authToken(passcode: string): Promise<string> {
  const bytes = new TextEncoder().encode(`sc-program:${passcode}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Only allow same-site relative paths after login. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
}
