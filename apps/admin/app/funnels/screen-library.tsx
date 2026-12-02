"use client";

import type { AdminScreen, AdminScreensResponse } from "@speakup/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { useApi } from "@/lib/use-admin-api";
import { ScreenThumb } from "./[slug]/graph/screen-thumb";
import { screenKey, screenName } from "./[slug]/graph/library";
import { THUMB_HEIGHT, THUMB_WIDTH } from "./[slug]/graph/thumb-size";

/*
 * The screen library's data and pieces shared by the editor's panel and the funnels page's
 * Library tab (funnel builder phase 5, brief §3.6a).
 */

export const screensKey = ["admin-screens"] as const;

/** The framed phone's height for its width (screen-thumb.tsx scales the whole frame). */
const THUMB_RATIO = THUMB_HEIGHT / THUMB_WIDTH;

/**
 * Every funnel's screens (`GET /v1/admin/screens`), and starring: a star shows at once and is
 * undone if the API refuses it. `enabled`: fetch only once the library is shown.
 */
export function useScreenLibrary(enabled = true) {
  const api = useApi();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: screensKey,
    queryFn: () => api.getAdminScreens(),
    enabled,
    // Other admins' screens change while this one works: refetch when the tab comes back.
    staleTime: 30_000,
  });
  const star = useMutation({
    mutationFn: ({ screen, starred }: { screen: AdminScreen; starred: boolean }) =>
      api.setScreenStar(screen.funnel.slug, screen.nodeId, starred),
    onMutate: async ({ screen, starred }) => {
      await queryClient.cancelQueries({ queryKey: screensKey });
      const before = queryClient.getQueryData<AdminScreensResponse>(screensKey);
      if (before) {
        const key = screenKey(screen);
        queryClient.setQueryData<AdminScreensResponse>(screensKey, {
          screens: before.screens.map((s) => (screenKey(s) === key ? { ...s, starred } : s)),
        });
      }
      return { before };
    },
    onError: (_err, _vars, context) => {
      if (context?.before) queryClient.setQueryData(screensKey, context.before);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: screensKey }),
  });
  return {
    query,
    setStar: (screen: AdminScreen, starred: boolean) => star.mutate({ screen, starred }),
    starFailed: star.isError,
  };
}

/** Stars or unstars a screen for the whole team. */
export function StarButton({
  screen,
  onToggle,
}: {
  screen: AdminScreen;
  onToggle: (screen: AdminScreen, starred: boolean) => void;
}) {
  const name = screenName(screen);
  return (
    <button
      type="button"
      aria-pressed={screen.starred}
      aria-label={`Star “${name}”`}
      title={screen.starred ? "Starred for the team" : "Star for the team"}
      onClick={() => onToggle(screen, !screen.starred)}
      className={`btn btn-sm min-h-11 min-w-11 shrink-0 px-2 ${screen.starred ? "btn-primary" : "btn-secondary"}`}
    >
      <Icon name="star" className="size-4" />
    </button>
  );
}

/**
 * Mounts its children once they're near the visible part of the page, and keeps them: a library of
 * two hundred rendered screens only renders the ones scrolled to. Without IntersectionObserver
 * (tests, very old browsers) they're mounted at once.
 */
export function LazyMount({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = ref.current;
    if (shown || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown(true);
      },
      { rootMargin: "400px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [shown]);
  return (
    <div ref={ref} style={{ width, height }} className="shrink-0 overflow-hidden rounded-xl bg-lav">
      {shown && children}
    </div>
  );
}

/** A library screen as a small phone (in its own funnel's theme), rendered once it's scrolled to. */
export function LibraryThumb({ screen, width }: { screen: AdminScreen; width: number }) {
  const height = Math.round(width * THUMB_RATIO);
  return (
    <LazyMount width={width} height={height}>
      <ScreenThumb
        slug={screen.funnel.slug}
        id={screen.nodeId}
        node={screen.node}
        theme={screen.theme}
        width={width}
      />
    </LazyMount>
  );
}
