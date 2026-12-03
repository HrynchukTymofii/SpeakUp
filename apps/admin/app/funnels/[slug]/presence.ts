"use client";

import { FUNNEL_PRESENCE_HEARTBEAT_MS } from "@speakup/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-admin-api";
import { FUNNEL_PRESENCE_QUERY_KEY } from "../presence-query";

/** Tailwind's `lg`: below it the editor page shows only "works on a computer". */
const EDITOR_MEDIA = "(min-width: 1024px)";

function subscribeEditorMedia(onChange: () => void) {
  const media = window.matchMedia?.(EDITOR_MEDIA);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}
const readEditorMedia = () => window.matchMedia?.(EDITOR_MEDIA).matches ?? false;

/**
 * Whether the window is wide enough to show the editor. False on the server and in the first
 * render (no window there), so hydration matches; it updates as the window is resized.
 */
export function useEditorFits(): boolean {
  return useSyncExternalStore(subscribeEditorMedia, readEditorMedia, () => false);
}

/**
 * Leaves still on their way, by slug. A remount on the same funnel within one round trip (strict
 * mode in dev, a resize across 1024 px and back, leaving and re-entering quickly) would otherwise
 * race them: its first heartbeat could land before the old DELETE, which then deletes the new row.
 */
const pendingLeaves = new Map<string, Promise<void>>();

/**
 * Tells other admins this funnel is open in the editor (issue #66): a heartbeat at once, every
 * FUNNEL_PRESENCE_HEARTBEAT_MS and when the page is shown again, and a leave when the editor goes
 * away. The API expires entries that stop beating, so a lost leave only means a short delay.
 *
 * Silent on purpose: presence is a hint for others, never in the way of this admin's editing, so
 * failures show nothing. A 403 won't change by asking again, so the heartbeat stops. A 404 keeps
 * beating: the admin app ships before the API, and an older API 404s the route until it's deployed.
 */
export function useFunnelPresence(slug: string, enabled: boolean) {
  const api = useApi();
  const queryClient = useQueryClient();
  // Read through a ref: a new client (a test swapping it) mustn't send a leave and a fresh heartbeat.
  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  }, [api]);

  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    // Every heartbeat not yet answered. A leave sent before one lands is undone by it: the server
    // finds no row to touch and re-creates it, listing this admin for another 75 s.
    const inflight = new Set<Promise<void>>();
    const beat = async () => {
      if (gone) return;
      const pendingLeave = pendingLeaves.get(slug);
      if (pendingLeave) {
        await pendingLeave;
        if (gone) return;
      }
      const request = apiRef.current.heartbeatFunnelPresence(slug);
      inflight.add(request);
      try {
        await request;
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 403) {
          gone = true;
          clearInterval(timer);
        }
      } finally {
        inflight.delete(request);
      }
    };
    const leave = async (keepalive: boolean) => {
      try {
        await (keepalive
          ? apiRef.current.leaveFunnelPresence(slug, { keepalive: true })
          : apiRef.current.leaveFunnelPresence(slug));
      } catch {
        // The entry expires on its own.
      }
    };

    void beat();
    const timer = setInterval(() => void beat(), FUNNEL_PRESENCE_HEARTBEAT_MS);
    // Hidden tabs get their timers throttled: catch up as soon as the admin is back.
    const onVisibility = () => {
      if (document.visibilityState === "visible") void beat();
    };
    // Back from the back/forward cache after a pagehide leave: present again.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void beat();
    };
    // Unmount effects don't run when the tab closes; a keepalive request outlives the page. It
    // must start synchronously, so it doesn't wait for a heartbeat in flight: best effort.
    const onPageHide = () => void leave(true);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("pagehide", onPageHide);
      if (gone) return;
      gone = true;
      // Back on the list, its presence query may already have read this tab's row: refresh it
      // once the leave has landed (or failed), so the tab you're on never shows you.
      // An earlier instance's leave goes first too, so the next mount waits for both.
      const done: Promise<void> = Promise.allSettled([...inflight, pendingLeaves.get(slug)])
        .then(() => leave(false))
        .then(() => queryClient.invalidateQueries({ queryKey: FUNNEL_PRESENCE_QUERY_KEY }))
        // A failed refetch is the list's to show; it mustn't reject the heartbeats awaiting this.
        .catch(() => undefined);
      pendingLeaves.set(slug, done);
      void done.then(() => {
        if (pendingLeaves.get(slug) === done) pendingLeaves.delete(slug);
      });
    };
  }, [slug, enabled, queryClient]);
}
