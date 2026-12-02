/**
 * The funnels this app renders. The dev switcher (components/funnel/FunnelSwitcher) lists them.
 * Each funnel owns a path prefix and its own saved state; the first one also owns every path no other funnel claims
 * (its paywall at /plan, /success, the legal pages).
 */
import { STORAGE_KEY } from "../config/funnel.ts";
import { STORAGE_KEYS, V2_VARIANTS, type V2Variant } from "./v1/keys.ts";
import { V3_STORAGE_KEYS } from "./v3/keys.ts";

const VARIANT_NOTES: Record<V2Variant, string> = {
  "v2-blue": "v2, blue look + paywall F v2",
  "v2-green": "v2, graphite / lime look + paywall L",
  "v2-graphite": "v2, graphite look + paywall G",
  "v2-violet": "v2, violet look + paywall H",
};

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
    note: "v1 in graphite / electric lime",
    storageKey: STORAGE_KEYS.v2,
  },
  ...V2_VARIANTS.map((id) => ({
    id,
    name: `Unmuted ${id.replace("-", " ")}`,
    href: `/${id}`,
    note: VARIANT_NOTES[id],
    storageKey: STORAGE_KEYS[id],
  })),
  {
    id: "v3-moment",
    name: "Unmuted v3: The Moment",
    href: "/v3-moment",
    note: "Rebuilds one real moment; light look, marked answers",
    storageKey: V3_STORAGE_KEYS["v3-moment"],
  },
  {
    id: "v3-gap",
    name: "Unmuted v3: The Gap",
    href: "/v3-gap",
    note: "Assessment with a score; dark look, level meters",
    storageKey: V3_STORAGE_KEYS["v3-gap"],
  },
];

export function funnelAt(pathname: string): FunnelEntry {
  return (
    FUNNELS.slice(1).find((f) => pathname === f.href || pathname.startsWith(`${f.href}/`)) ??
    FUNNELS[0]
  );
}
