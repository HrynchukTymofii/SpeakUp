"use client";

import { FunnelDefinitionV2Schema, isSplitNode, toV2 } from "@speakup/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { Mascot } from "@/components/mascot";
import { funnelStoreKey } from "@/funnel/funnel-context";
import { useFunnelStore } from "@/funnel/store";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { FunnelProviderClient } from "../../../../start/funnel-client";
import { DeviceFrame, FRAME_SIZE } from "../device-frame";
import { fitScale } from "../fit-scale";
import { useFunnelMediaSizes } from "../graph/media";
import { useFunnelPreviewDevice } from "../preview-device";
import { VisitorHeader } from "../visitor-header";
import { TryDock } from "./try-dock";

/**
 * A test run: the real funnel, step by step, so an admin can check everything works before
 * launch: recording, analysis, sign-up and paywall included. It uses the saved draft when there
 * is one (else what visitors see), so a draft funnel or unpublished changes can be tried too.
 *
 * What runs is real: the recording is analyzed, sign-up attaches the check to the admin's
 * account, checkout charges. Events carry `test_run: true`. A session for a draft funnel isn't
 * linked to it, so it doesn't count in its numbers; a live funnel's test sessions do count.
 *
 * It's drawn in a phone or desktop frame (the admin's last choice) with the visitor's header, and
 * the controls float in a dock, so the screens look as a visitor sees them. Switching the frame
 * (or crossing `sm`, or rescaling the phone) only changes classes and styles around the funnel,
 * never its position in the tree, so the run keeps going.
 */
export function TryFunnel({ slug, children }: { slug: string; children: ReactNode }) {
  const api = useApi();
  const router = useRouter();
  const pathname = usePathname();
  const [device, setDevice] = useFunnelPreviewDevice();
  // The draft's uploaded media, sized as visitors will get it (issue #72).
  const assetSizes = useFunnelMediaSizes();
  // The branch each A/B split takes in this run, as the admin picked it (the store's draws).
  const picks = useFunnelStore((s) => s.splits) ?? {};
  const detail = useQuery({
    queryKey: ["admin-funnel", slug],
    queryFn: () => api.getAdminFunnel(slug),
    // Steps move with every answer; refetching mid-run would only re-render the funnel.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (count, err) => !(err instanceof ApiClientError && err.status < 500) && count < 1,
  });

  if (detail.isPending) return <p className="px-4 pt-8 text-muted">Loading…</p>;
  // Only a failed first load: a failed refetch keeps the run that's in progress.
  if (detail.isError && !detail.data) {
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
        <BackLink href="/admin/funnels">All funnels</BackLink>
      </div>
    );
  }

  const { funnel, draft, definition, draftInvalid } = detail.data;
  // A v1 list (from an API not yet serving graphs) plays as the chain it converts to.
  const runs = toV2(draft ?? definition);
  const runsEmpty = Object.keys(runs.nodes).length === 0;
  // An emptied draft of a published funnel: the run is empty, but visitors aren't.
  const onlyDraftEmpty = runsEmpty && Object.keys(toV2(definition).nodes).length > 0;
  // A saved draft may be half-built (a screen nothing leads to, a loop…): it isn't played, since
  // a loop would never end and the rules visitors' funnels pass don't hold. The editor marks why.
  const unplayable = !runsEmpty && !FunnelDefinitionV2Schema.safeParse(runs).success;
  const basePath = `/admin/funnels/${slug}/try`;
  const startOver = () => {
    // A fresh visitor: no answers, recording or claim from an earlier run of this funnel.
    const store = useFunnelStore.getState();
    store.reset();
    store.enterFunnel(funnelStoreKey(slug, true), funnel.version);
    router.replace(basePath);
  };

  return (
    // From `sm` up: exactly the window below the admin header (h-14 + 1 px border = 57 px), so
    // the frame fits in it and the page never scrolls; the frame's screen scrolls instead.
    <main className="sm:flex sm:h-[calc(100dvh-57px-env(safe-area-inset-top))] sm:flex-col sm:px-6 sm:py-7">
      <FitPhone on={device === "phone"}>
        <DeviceFrame device={device} address={`/f/${slug}`} scrollResetKey={pathname}>
          {/*
           * What a new visitor sees above the funnel; a picture only, so it can't be tapped. The
           * wrapper is the sticky box: as the viewport's own child it stays put while a step scrolls.
           */}
          <div inert className="sticky top-0 z-20 hidden sm:block">
            <VisitorHeader />
          </div>
          {/*
           * The same column as the real funnel's layout (app/(product)/start/layout.tsx). Below
           * 640 px there's no frame, so the column itself fills the window (sticky Continue sits at
           * the bottom); in a frame it fills the viewport instead.
           */}
          <div className="mx-auto flex min-h-[calc(100dvh-57px)] w-full max-w-md flex-1 flex-col px-4 pt-5 sm:min-h-auto">
            {runsEmpty ? (
              // A new funnel starts empty; the funnel itself would wait forever for a first step.
              <div className="flex flex-col items-center gap-5 pt-10 text-center">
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
                <Link href={`/admin/funnels/${slug}`} className="btn btn-primary">
                  Add screens in the editor
                </Link>
              </div>
            ) : unplayable ? (
              <div className="flex flex-col items-center gap-5 pt-10 text-center">
                <Mascot mood="thinking" size={96} />
                <div className="flex flex-col gap-2">
                  <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">
                    This draft can’t be tried yet
                  </h1>
                  <p className="text-muted">
                    Fix the problems marked in the editor to try this draft.
                  </p>
                </div>
                <Link href={`/admin/funnels/${slug}`} className="btn btn-primary">
                  Fix it in the editor
                </Link>
              </div>
            ) : (
              <FunnelProviderClient
                slug={slug}
                version={funnel.version}
                definition={runs}
                assets={assetSizes}
                basePath={basePath}
                testRun
              >
                {children}
              </FunnelProviderClient>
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
        splits={Object.entries(runs.nodes).flatMap(([id, node]) =>
          isSplitNode(node)
            ? [
                {
                  id,
                  branches: node.content.branches,
                  picked: picks[id] ?? node.content.branches[0]?.id ?? "",
                },
              ]
            : [],
        )}
        onPickBranch={(splitId, branchId) =>
          useFunnelStore.getState().setSplits({ ...picks, [splitId]: branchId })
        }
      />
    </main>
  );
}

/**
 * From `sm` up, in phone mode: the framed 414×868 phone scaled evenly to fit the space `main`
 * leaves under the header, and centered in it, so it keeps a real phone's proportions on any
 * window. The same stage as the editor's preview (ScreenPreview): an outer box of the scaled
 * size, holding the full-size frame scaled from its top-left corner. The stage's transform also
 * keeps `position: fixed` layers inside the frame, as the viewport's own `translateZ(0)` does.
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
