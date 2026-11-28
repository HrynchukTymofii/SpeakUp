"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { Mascot } from "@/components/mascot";
import { funnelStoreKey } from "@/funnel/funnel-context";
import { useFunnelStore } from "@/funnel/store";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { FunnelProviderClient } from "../../../../start/funnel-client";
import { DeviceFrame } from "../device-frame";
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
 * only changes classes around the funnel, never its position in the tree, so the run keeps going.
 */
export function TryFunnel({ slug, children }: { slug: string; children: ReactNode }) {
  const api = useApi();
  const router = useRouter();
  const pathname = usePathname();
  const [device, setDevice] = useFunnelPreviewDevice();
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
  const runs = draft ?? definition;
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
    // the frame fills it and the page never scrolls; the frame's screen scrolls instead.
    <main className="sm:flex sm:h-[calc(100dvh-57px-env(safe-area-inset-top))] sm:flex-col sm:px-6 sm:py-7">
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
          {runs.steps.length === 0 ? (
            // A new funnel starts empty; the funnel itself would wait forever for a first step.
            <div className="flex flex-col items-center gap-5 pt-10 text-center">
              <Mascot mood="thinking" size={96} />
              <h1 className="text-[28px] leading-tight font-bold tracking-[-0.02em]">
                This funnel has no screens yet
              </h1>
              <Link href={`/admin/funnels/${slug}`} className="btn btn-primary">
                Add screens in the editor
              </Link>
            </div>
          ) : (
            <FunnelProviderClient
              slug={slug}
              version={funnel.version}
              definition={runs}
              basePath={basePath}
              testRun
            >
              {children}
            </FunnelProviderClient>
          )}
        </div>
      </DeviceFrame>
      <TryDock
        slug={slug}
        name={funnel.name}
        hasDraft={draft !== null}
        draftInvalid={draftInvalid}
        device={device}
        onDeviceChange={setDevice}
        onStartOver={startOver}
      />
    </main>
  );
}
