/**
 * The funnels this app renders. The dev switcher (components/funnel/FunnelSwitcher) lists them.
 * Each funnel owns a path prefix and its own saved state; the first one also owns every path no other funnel claims
 * (its paywall at /plan, /success, the legal pages).
 */
import { STORAGE_KEY } from "../config/funnel.ts";
import { STORAGE_KEYS } from "./v1/keys.ts";

export interface FunnelEntry {
  id: string;
  name: string;
  /** Where the funnel starts. Also the path prefix it owns (except the first funnel's "/"). */
  href: string;
  /** One line for the switcher. */
  note: string;
  /** localStorage key of its saved run: the switcher's "Restart" clears it. */
  storageKey: string;
}

export const FUNNELS: FunnelEntry[] = [
  {
    id: "quiz",
    name: "Unmuted quiz",
    href: "/",
    note: "The imported quiz (Cobalt Glow)",
    storageKey: STORAGE_KEY,
  },
  {
    id: "v1",
    name: "Unmuted v1",
    href: "/v1",
    note: "From docs/unmuted-v1-funnel.md",
    storageKey: STORAGE_KEYS.v1,
  },
  {
    id: "v2",
    name: "Unmuted v2",
    href: "/v2",
    note: "Copy of v1, for paywall experiments",
    storageKey: STORAGE_KEYS.v2,
  },
];

export function funnelAt(pathname: string): FunnelEntry {
  return (
    FUNNELS.slice(1).find((f) => pathname === f.href || pathname.startsWith(`${f.href}/`)) ??
    FUNNELS[0]
  );
}
