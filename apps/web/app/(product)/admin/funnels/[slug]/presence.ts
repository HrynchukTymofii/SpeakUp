"use client";

import { FUNNEL_PRESENCE_HEARTBEAT_MS } from "@speakup/shared";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { ApiClientError } from "@/lib/api";
import { useApi } from "@/lib/use-api";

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
 * Tells other admins this funnel is open in the editor (issue #66): a heartbeat at once, every
 * FUNNEL_PRESENCE_HEARTBEAT_MS and when the page is shown again, and a leave when the editor goes
 * away. The API expires entries that stop beating, so a lost leave only means a short delay.
 *
 * Silent on purpose: presence is a hint for others, never in the way of this admin's editing, so
 * failures show nothing. A 403 or 404 won't change by asking again, so the heartbeat stops.
 */
export function useFunnelPresence(slug: string, enabled: boolean) {
  const api = useApi();
  // The client changes with the Clerk session; that mustn't send a leave and a fresh heartbeat.
  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  }, [api]);

  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    const beat = async () => {
      if (gone) return;
      try {
        await apiRef.current.heartbeatFunnelPresence(slug);
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 403 || err.status === 404)) {
          gone = true;
          clearInterval(timer);
        }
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
    // Unmount effects don't run when the tab closes; a keepalive request outlives the page.
    const onPageHide = () => void leave(true);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("pagehide", onPageHide);
      if (!gone) void leave(false);
      gone = true;
    };
  }, [slug, enabled]);
}
