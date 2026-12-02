/** One path segment: unreserved URL characters only (no "%", so nothing is encoded). */
const SEGMENT = /^[A-Za-z0-9._~-]+$/;

/**
 * The API path for `/api/admin/<segments>`, or null. Every segment must be plain URL-safe text
 * and none may be "." or "..", so the result can only ever be under /v1/admin. Both the segments
 * Next decoded (where "%2e%2e" became "..") and the raw URL path are checked: a path is refused if
 * either is odd or if they disagree (a "%2F" hiding a slash).
 */
export function adminApiPath(segments: readonly string[], pathname: string): string | null {
  if (segments.length === 0) return null;
  for (const segment of segments) {
    if (!SEGMENT.test(segment) || /^\.+$/.test(segment)) return null;
  }
  const joined = segments.join("/");
  if (pathname !== `/api/admin/${joined}`) return null;
  return `/v1/admin/${joined}`;
}
