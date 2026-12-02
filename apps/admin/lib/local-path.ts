/**
 * Where to go after signing in (`/login?next=…`). Only a path on this site counts: anything that
 * could point at another host ("//host", "/\host", a full URL) or carry control characters is
 * replaced by "/", so the login page can't be used as an open redirect. /login itself and the
 * API routes aren't pages to come back to.
 */
export function localPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return "/";
  }
  // Raw or percent-encoded control characters (header splitting, "\r\n").
  if (/[\u0000-\u001f\u007f\\]|%[01][0-9a-f]|%7f/i.test(next)) return "/";
  const { pathname } = new URL(next, "http://admin.local");
  if (pathname === "/login" || pathname.startsWith("/api/")) return "/";
  return next;
}

/** The login page, coming back to `next` afterwards. */
export function loginPath(next: string): string {
  const back = localPath(next);
  return back === "/" ? "/login" : `/login?next=${encodeURIComponent(back)}`;
}
