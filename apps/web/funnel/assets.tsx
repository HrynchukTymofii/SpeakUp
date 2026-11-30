"use client";

import {
  funnelAssetPath,
  type FunnelAssetId,
  type FunnelAssetMeta,
  type FunnelAssetsMeta,
} from "@speakup/shared";
import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { publicEnv } from "@/lib/env";

/**
 * Uploaded funnel media (issue #72). A definition holds only asset ids; the file is loaded from
 * the API (`GET /v1/assets/:id`, a redirect to the private bucket), and its measured size comes
 * with the funnel (`FunnelResponse.funnel.assets`) so screens reserve the space before it loads.
 */

/** Where the browser loads an uploaded asset. */
export const funnelAssetUrl = (id: FunnelAssetId) =>
  `${publicEnv.NEXT_PUBLIC_API_URL}${funnelAssetPath(id)}`;

const FunnelAssetsContext = createContext<FunnelAssetsMeta>({});

/** The sizes of the media the funnel (or the editor's preview) shows. */
export function FunnelAssetsProvider({
  assets,
  children,
}: {
  assets: FunnelAssetsMeta;
  children: ReactNode;
}) {
  return <FunnelAssetsContext.Provider value={assets}>{children}</FunnelAssetsContext.Provider>;
}

/** An asset's kind and size; undefined when unknown (the media still loads, unsized). */
export function useFunnelAssetMeta(id: FunnelAssetId | undefined): FunnelAssetMeta | undefined {
  const assets = useContext(FunnelAssetsContext);
  return id === undefined ? undefined : assets[id];
}

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether the visitor asked for less motion; follows the setting while the page is open. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}
