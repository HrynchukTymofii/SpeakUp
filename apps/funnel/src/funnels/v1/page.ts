/**
 * The window around the funnel column. Dark reflection screens paint the whole window navy, so on a
 * wide screen they read as a full page instead of a phone mock-up on a light background.
 */

/** Class on <html> while a dark screen is shown (styled in screens/v1.module.css). */
export const DARK_PAGE = "v1-dark";

/** Browser bar colours: the light one matches `themeColor` in app/layout.tsx, the dark one --navy. */
const BAR = { light: "#F5F5F4", dark: "#0F1B3D" } as const;

interface Doc {
  documentElement: { classList: { toggle(name: string, on: boolean): unknown } };
  querySelector(sel: string): { setAttribute(name: string, value: string): void } | null;
  /** The window, to read the funnel's theme (a v2 look re-maps --navy and --bg). */
  defaultView?: {
    getComputedStyle(el: never): { getPropertyValue(name: string): string };
  } | null;
}

export function paintPage(doc: Doc, dark: boolean): void {
  doc.documentElement.classList.toggle(DARK_PAGE, dark);
  const themed = doc.defaultView
    ?.getComputedStyle(doc.documentElement as never)
    .getPropertyValue(dark ? "--navy" : "--bg")
    .trim();
  doc
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", themed || (dark ? BAR.dark : BAR.light));
}

/** Scroll (px) after which the paywall timer slides in: a few px of rubber-band bounce don't count. */
const TIMER_AFTER = 12;

/** The paywall timer stays out of the way at the top and appears once the visitor starts scrolling. */
export function timerShown(scrollY: number): boolean {
  return scrollY > TIMER_AFTER;
}
