"use client";

import {
  toV2,
  type FunnelAssetsMeta,
  type FunnelDefinitionV2,
  type FunnelDraftDefinition,
  type FunnelStepDef,
} from "@speakup/shared";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { publicEnv } from "@/lib/env";
import { setEventContext } from "./analytics";
import { funnelApi } from "./api";
import { FunnelAssetsProvider } from "./assets";
import { readAttribution } from "./attribution";
import { FunnelPreviewContext, FunnelTestRunContext } from "./preview";
import { useFunnelStore } from "./store";
import type { FunnelGraph } from "./types";

/** The funnel a page renders: which one (for the session and analytics), its graph and its URLs. */
export interface FunnelContextValue {
  slug: string;
  /** Content revision played (`Funnel.version`), not the definition's schema format. */
  version: number;
  graph: FunnelGraph;
  /** Step URLs are `${basePath}/<stepId>`: "/start" or "/f/<slug>". */
  basePath: string;
  /** An admin's test run: the guest session isn't linked to the funnel or attributed. */
  testRun: boolean;
}

/**
 * Which funnel the visitor store holds. A test run has its own key, so it never resumes a real
 * visit of the same funnel in this browser, and a real visit never resumes a test run.
 */
export const funnelStoreKey = (slug: string, testRun: boolean) => (testRun ? `test:${slug}` : slug);

const FunnelContext = createContext<FunnelContextValue | null>(null);

/** Hosts whose referrer is navigation inside SpeakUp, not a traffic source. */
function ownHosts(): string[] {
  const configured = [publicEnv.NEXT_PUBLIC_SITE_URL, publicEnv.NEXT_PUBLIC_APP_URL]
    .filter((url): url is string => Boolean(url))
    .map((url) => new URL(url).hostname);
  return [window.location.hostname, ...configured];
}

/**
 * The definition this visitor plays. Normally the one the page loaded; but a visitor whose guest
 * session started on an older version keeps playing that one (the API checks their answers
 * against it), so it is fetched by version. If that fails, the loaded one is used.
 */
function usePlayedFunnel(
  slug: string,
  loaded: PlayedFunnel,
  storeKey: string,
  testRun: boolean,
): PlayedFunnel | null {
  const pinned = useFunnelStore((s) =>
    !testRun && s.funnelSlug === storeKey && s.guestToken ? s.funnelVersion : null,
  );
  const wanted = pinned !== null && pinned !== loaded.version ? pinned : null;
  const [fetched, setFetched] = useState<{ version: number; played: PlayedFunnel | null } | null>(
    null,
  );
  useEffect(() => {
    if (wanted === null) return;
    let live = true;
    funnelApi
      .getFunnelVersion(slug, wanted)
      .then(
        ({ funnel }) =>
          live &&
          setFetched({
            version: wanted,
            played: { version: wanted, graph: funnel.definition, assets: funnel.assets },
          }),
      )
      .catch(() => live && setFetched({ version: wanted, played: null }));
    return () => {
      live = false;
    };
  }, [slug, wanted]);

  if (wanted === null) return loaded;
  if (fetched?.version !== wanted) return null; // still loading
  return fetched.played ?? loaded;
}

/** A version of the funnel as played: its graph and the sizes of its uploaded media. */
interface PlayedFunnel {
  version: number;
  graph: FunnelGraph;
  assets: FunnelAssetsMeta;
}

const NO_ASSETS: FunnelAssetsMeta = {};

/**
 * Makes one funnel definition available to the shell and the steps. Before any step mounts it
 * points the persisted store at this funnel (a different funnel starts fresh), records first-touch
 * attribution from the landing URL, and tags analytics events with the funnel. Children render
 * only after that, so the guest session is created for this funnel with its attribution. A v1
 * list is converted to the graph the engine walks (`toV2`).
 */
export function FunnelProvider({
  slug,
  version,
  definition,
  assets = NO_ASSETS,
  basePath,
  testRun = false,
  children,
}: {
  slug: string;
  version: number;
  definition: FunnelDraftDefinition | FunnelDefinitionV2;
  /** The sizes of the uploaded media the screens use (issue #72); none: they load unsized. */
  assets?: FunnelAssetsMeta | undefined;
  basePath: string;
  /** An admin's test run (`/admin/funnels/<slug>/try`): events carry `test_run: true`. */
  testRun?: boolean;
  children: ReactNode;
}) {
  // Steps render only once the store belongs to this funnel, never with another funnel's state.
  const storeKey = funnelStoreKey(slug, testRun);
  const entered = useFunnelStore((s) => s.funnelSlug === storeKey);
  const loaded = useMemo(
    () => ({ version, graph: toV2(definition), assets }),
    [version, definition, assets],
  );
  const played = usePlayedFunnel(slug, loaded, storeKey, testRun);
  const playedVersion = played?.version ?? version;

  // Layout effect: runs before the children's effects (guest session, step redirects) and before
  // paint. Attribution comes after enterFunnel, which clears it when the funnel changes (a new
  // funnel is a new session with its own first touch). React re-renders with the entered store
  // only after this whole effect, so the steps never see a half-entered funnel.
  useLayoutEffect(() => {
    const store = useFunnelStore.getState();
    store.enterFunnel(storeKey, version);
    // An admin's test run isn't traffic: no UTM / referrer to record.
    if (!testRun) {
      store.captureAttribution(
        readAttribution(window.location.search, document.referrer, ownHosts()),
      );
    }
    setEventContext({
      funnel_id: slug,
      funnel_version: playedVersion,
      // Lets the Amplitude charts leave out admins trying a funnel before launch.
      ...(testRun ? { test_run: true } : {}),
    });
    return () => setEventContext(null);
  }, [slug, version, playedVersion, testRun, storeKey]);

  if (!played) return <div className="flex-1" aria-busy />;
  const value = { slug, version: played.version, graph: played.graph, basePath, testRun };
  return (
    <FunnelContext.Provider value={value}>
      <FunnelTestRunContext.Provider value={testRun}>
        <FunnelAssetsProvider assets={played.assets}>
          {entered ? children : <div className="flex-1" aria-busy />}
        </FunnelAssetsProvider>
      </FunnelTestRunContext.Provider>
    </FunnelContext.Provider>
  );
}

/**
 * The funnel editor's preview: the same context the steps read, without FunnelProvider's side
 * effects (entering the visitor store, attribution, analytics context). Also turns on
 * FunnelPreviewContext, so steps use sample data and act on nothing.
 */
export function FunnelPreviewScope({
  slug,
  children,
  ...funnel
}: {
  slug: string;
  children: ReactNode;
} & (
  | {
      /** The editor's funnel. */
      graph: FunnelGraph;
    }
  | {
      /** Screens as a list (the editor's gallery of the default funnel's screens). */
      steps: FunnelStepDef[];
    }
)) {
  const steps = "steps" in funnel ? funnel.steps : undefined;
  const given = "graph" in funnel ? funnel.graph : undefined;
  const graph = useMemo(() => given ?? toV2({ version: 1, steps: steps ?? [] }), [given, steps]);
  const value = { slug, version: 0, graph, basePath: `/f/${slug}`, testRun: false };
  return (
    <FunnelContext.Provider value={value}>
      <FunnelPreviewContext.Provider value>{children}</FunnelPreviewContext.Provider>
    </FunnelContext.Provider>
  );
}

export function useFunnel(): FunnelContextValue {
  const value = useContext(FunnelContext);
  if (!value) throw new Error("useFunnel() must be used inside a FunnelProvider");
  return value;
}
