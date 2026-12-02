/** Body scroll lock that also works in iOS Safari / WKWebView (overflow:hidden alone doesn't stop the page). */
let saved = 0;
let locks = 0;

export function lockScroll() {
  if (locks++ > 0) return;
  saved = window.scrollY;
  const b = document.body.style;
  b.position = "fixed";
  b.top = `-${saved}px`;
  b.left = "0";
  b.right = "0";
  b.width = "100%";
}

export function unlockScroll() {
  if (--locks > 0) return;
  locks = 0;
  const b = document.body.style;
  b.position = "";
  b.top = "";
  b.left = "";
  b.right = "";
  b.width = "";
  window.scrollTo(0, saved);
}
