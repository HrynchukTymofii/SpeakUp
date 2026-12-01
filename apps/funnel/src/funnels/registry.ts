/**
 * The funnels this app renders. The dev switcher (components/funnel/FunnelSwitcher) lists them.
 * Each funnel owns a path prefix and its own saved state; the first one also owns every path no other funnel claims
 * (its paywall at /plan, /success, the legal pages).
 */
export interface FunnelEntry {
  id: string;
  name: string;
  /** Where the funnel starts. Also the path prefix it owns (except the first funnel's "/"). */
  href: string;
  /** One line for the switcher. */
  note: string;
}

export const FUNNELS: FunnelEntry[] = [
  { id: "quiz", name: "Unmuted quiz", href: "/", note: "The imported quiz (Cobalt Glow)" },
];

export function funnelAt(pathname: string): FunnelEntry {
  return (
    FUNNELS.slice(1).find((f) => pathname === f.href || pathname.startsWith(`${f.href}/`)) ??
    FUNNELS[0]
  );
}
