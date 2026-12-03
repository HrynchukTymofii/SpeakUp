"use client";

import { memoryStorage, Player, type FunnelPlayerEvent } from "@speakup/funnel-renderer";
import { ConsentContext, customBlocks, type ConsentAdapter } from "@speakup/funnel-renderer/custom";
import { FunnelDefinitionV2Schema, isSplitNode, toV2 } from "@speakup/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { Mascot } from "@/components/mascot";
import { ApiClientError } from "@/lib/api";
import { funnelAssetUrl } from "@/lib/asset-url";
import { useApi } from "@/lib/use-admin-api";
import { templateSystemScreens } from "../../_preview/system-screens";
import { DeviceFrame, FRAME_SIZE } from "../device-frame";
import { fitScale } from "../fit-scale";
import { useFunnelPreviewDevice } from "../preview-device";
import { TryDock } from "./try-dock";

/** A test run asks for no consent: nothing in it is tracked. */
const NO_CONSENT: ConsentAdapter = { required: false, consent: null, decide: () => {} };

const MESSAGE = "mx-auto flex w-full max-w-md flex-col items-center gap-5 px-4 pt-10 text-center";

/**
 * A test run: the funnel, screen by screen, so an admin can walk every way through it before
 * launch. It uses the saved draft when there is one (else what visitors see), so a draft funnel or
 * unpublished changes can be tried too.
 *
 * It plays in the block funnel player (@speakup/funnel-renderer), kept in memory: nothing is sent
 * to the API, tracked or saved, and a reload starts over. Block screens play as visitors get them,
 * custom blocks included. An older template screen is its placeholder with one button per exit
 * (_preview/system-screens.tsx) that leaves through that exit, so every wire can be followed.
 *
 * It's drawn in a phone or desktop frame (the admin's last choice), and the controls float in a
 * dock, so the screens look as a visitor sees them. Switching the frame (or crossing `sm`, or
 * rescaling the phone) only changes classes and styles around the funnel, never its position in
 * the tree, so the run keeps going.
 */
export function TryFunnel({ slug }: { slug: string }) {
  const api = useApi();
  const [device, setDevice] = useFunnelPreviewDevice();
  // A new run (Start over, or another split branch) is a new player with its own memory.
  const [run, setRun] = useState(0);
  // The branch each A/B split takes in this run, as the admin picked it.
  const [picks, setPicks] = useState<Record<string, string>>({});
  // Counts the screens shown, so the frame scrolls back to the top on each new one.
  const [shown, setShown] = useState(0);
  const detail = useQuery({
    queryKey: ["admin-funnel", slug],
    queryFn: () => api.getAdminFunnel(slug),
    // Screens move with every answer; refetching mid-run would only re-render the funnel.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (count, err) => !(err instanceof ApiClientError && err.status < 500) && count < 1,
  });
  const runs = useMemo(
    () => (detail.data ? toV2(detail.data.draft ?? detail.data.definition) : undefined),
    [detail.data],
  );
  const system = useMemo(() => (runs ? templateSystemScreens(runs) : {}), [runs]);

  if (detail.isPending) return <p className="px-4 pt-8 text-muted">Loading…</p>;
  // Only a failed first load: a failed refetch keeps the run that's in progress.
  if (!detail.data || !runs) {
    const status = detail.error instanceof ApiClientError ? detail.error.status : 0;
    return (
      <div className="flex flex-col items-center gap-5 px-4 pt-10 text-center">
        <Mascot mood="thinking" size={96} />
        <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">
          {status === 403
            ? "This page is for admins"
            : status === 404
              ? "There’s no funnel at this link"
              : "Couldn’t load the funnel"}
        </h1>
        <BackLink href="/funnels">All funnels</BackLink>
      </div>
    );
  }

  const { funnel, draft, definition, draftInvalid } = detail.data;
  const runsEmpty = Object.keys(runs.nodes).length === 0;
  // An emptied draft of a published funnel: the run is empty, but visitors aren't.
  const onlyDraftEmpty = runsEmpty && Object.keys(toV2(definition).nodes).length > 0;
  // A saved draft may be half-built (a screen nothing leads to, a loop…): it isn't played, since
  // the rules visitors' funnels pass don't hold. The editor marks why.
  const playable = runsEmpty ? undefined : FunnelDefinitionV2Schema.safeParse(runs);
  const startOver = () => setRun((n) => n + 1);
  // A test run draws nothing at random: each split takes its first branch, or the one picked.
  const splits = Object.entries(runs.nodes).flatMap(([id, node]) =>
    isSplitNode(node)
      ? [
          {
            id,
            branches: node.content.branches,
            picked: picks[id] ?? node.content.branches[0]?.id ?? "",
          },
        ]
      : [],
  );
  const onEvent = (event: FunnelPlayerEvent) => {
    if (event.type === "screen_viewed") setShown((n) => n + 1);
  };

  return (
    // From `sm` up: exactly the window, so the frame fits in it and the page never scrolls; the
    // frame's screen scrolls instead.
    <main className="sm:flex sm:h-dvh sm:flex-col sm:px-6 sm:py-7">
      <FitPhone on={device === "phone"}>
        <DeviceFrame device={device} address={`/f/${slug}`} scrollResetKey={String(shown)}>
          {/*
           * Below 640 px there's no frame, so the column itself fills the window; in a frame it
           * fills the viewport instead.
           */}
          <div className="flex min-h-dvh w-full flex-1 flex-col sm:min-h-auto">
            {runsEmpty ? (
              // A new funnel starts empty: there is nothing to play.
              <div className={MESSAGE}>
                <Mascot mood="thinking" size={96} />
                <div className="flex flex-col gap-2">
                  <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">
                    {onlyDraftEmpty
                      ? "Your saved changes have no screens yet"
                      : "This funnel has no screens yet"}
                  </h1>
                  {onlyDraftEmpty && (
                    <p className="text-muted">Visitors still see the published version.</p>
                  )}
                </div>
                <Link href={`/funnels/${slug}`} className="btn btn-primary">
                  Add screens in the editor
                </Link>
              </div>
            ) : !playable?.success ? (
              <div className={MESSAGE}>
                <Mascot mood="thinking" size={96} />
                <div className="flex flex-col gap-2">
                  <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">
                    This draft can’t be tried yet
                  </h1>
                  <p className="text-muted">
                    Fix the problems marked in the editor to try this draft.
                  </p>
                </div>
                <Link href={`/funnels/${slug}`} className="btn btn-primary">
                  Fix it in the editor
                </Link>
              </div>
            ) : (
              <ConsentContext.Provider value={NO_CONSENT}>
                <Player
                  key={`${funnel.version}:${funnel.updatedAt}:${run}`}
                  definition={playable.data}
                  storageKey={`admin-try:${slug}`}
                  storage={memoryStorage()}
                  custom={customBlocks}
                  system={system}
                  splitOverrides={Object.fromEntries(
                    splits.map((split) => [split.id, split.picked]),
                  )}
                  assetUrl={funnelAssetUrl}
                  onEvent={onEvent}
                />
              </ConsentContext.Provider>
            )}
          </div>
        </DeviceFrame>
      </FitPhone>
      <TryDock
        slug={slug}
        name={funnel.name}
        hasDraft={draft !== null}
        draftInvalid={draftInvalid}
        device={device}
        onDeviceChange={setDevice}
        onStartOver={startOver}
        splits={splits}
        onPickBranch={(splitId, branchId) => {
          // The player draws its splits when a run starts, so another branch is a new run.
          setPicks({ ...picks, [splitId]: branchId });
          startOver();
        }}
      />
    </main>
  );
}

/**
 * From `sm` up, in phone mode: the framed 414×868 phone scaled evenly to fit the space `main`
 * leaves, and centered in it, so it keeps a real phone's proportions on any window. The same stage
 * as the editor's preview (ScreenPreview): an outer box of the scaled size, holding the full-size
 * frame scaled from its top-left corner. The stage's transform also keeps `position: fixed` layers
 * inside the frame, as the viewport's own `translateZ(0)` does.
 *
 * Below `sm` (and on the desktop frame) the two inner wrappers are `display: contents`: they make
 * no box, so their size and transform do nothing and the funnel is full-bleed. CSS decides the
 * breakpoint, so there is nothing to hydrate, and the three wrappers are always rendered, so
 * neither the device, the breakpoint nor the scale moves the funnel in the tree.
 */
function FitPhone({ on, children }: { on: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const el = box.current;
    if (!on || !el || typeof ResizeObserver === "undefined") return;
    const fit = () =>
      setScale(fitScale({ width: el.clientWidth, height: el.clientHeight }, FRAME_SIZE.phone));
    fit();
    // Also fires when the window crosses `sm` and the box changes from full-bleed to the frame's.
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [on]);

  const { width, height } = FRAME_SIZE.phone;
  return (
    <div
      ref={box}
      // The web frame lays itself out in `main` (it fills up to its height), so this box steps aside.
      className={
        on ? "sm:flex sm:min-h-0 sm:flex-1 sm:items-center sm:justify-center" : "sm:contents"
      }
    >
      <div
        className={on ? "contents sm:block sm:shrink-0" : "contents"}
        style={on ? { width: width * scale, height: height * scale } : undefined}
      >
        <div
          className={on ? "contents sm:block" : "contents"}
          style={
            on
              ? { width, height, transform: `scale(${scale})`, transformOrigin: "top left" }
              : undefined
          }
        >
          {children}
        </div>
      </div>
    </div>
  );
}
