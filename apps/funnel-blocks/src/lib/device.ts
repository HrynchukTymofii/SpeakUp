/** Browser / platform detection. Meta in-app browsers (Facebook, Instagram, Messenger, Threads) get special care. */

export function ua(): string {
  return typeof navigator === "undefined" ? "" : navigator.userAgent || "";
}

export function isInAppBrowser(u = ua()): boolean {
  return /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Instagram|Messenger|Threads|Barcelona/i.test(u);
}

export function inAppName(u = ua()): "Instagram" | "Facebook" | "Messenger" | "Threads" | null {
  if (/Instagram/i.test(u)) return "Instagram";
  if (/Barcelona|Threads/i.test(u)) return "Threads";
  if (/Messenger|FB_IAB\/MESSENGER/i.test(u)) return "Messenger";
  if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(u)) return "Facebook";
  return null;
}

export function isIOS(u = ua()): boolean {
  return (
    /iPhone|iPad|iPod/i.test(u) ||
    (/Macintosh/.test(u) && typeof document !== "undefined" && "ontouchend" in document)
  );
}

export function isAndroid(u = ua()): boolean {
  return /Android/i.test(u);
}

/** Android: an intent link that reopens the URL in Chrome, falling back to the URL itself. */
export function chromeIntentUrl(href: string): string {
  const u = new URL(href);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(":", "")};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`;
}

/** iOS 17+: opens the URL in Safari from in-app browsers. Older iOS ignores it; the copy-link fallback covers that. */
export function safariUrl(href: string): string {
  return href.replace(/^https?:\/\//, (m) =>
    m === "https://" ? "x-safari-https://" : "x-safari-http://",
  );
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
}
