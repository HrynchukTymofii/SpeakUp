"use client";

import { createContext, useContext } from "react";

/**
 * True inside the funnel editor's screen preview (`/admin/funnels/<slug>`). Steps render there
 * as visitors see them but must not act on their own: no API calls for the visitor's session,
 * no analytics, no writes to the visitor store, no microphone, no sign-up, no autoplay. Screens
 * that show a visitor's own data use `preview-samples.ts` instead.
 */
export const FunnelPreviewContext = createContext(false);

export const useIsFunnelPreview = () => useContext(FunnelPreviewContext);

/**
 * True for the small screens on the editor's board: a preview that holds still. Screens that
 * play something on their own in a preview (the plan loader's progress, the results' "Analyzing"
 * pause) show one fixed moment instead, so a board of many screens runs no timers.
 */
export const FunnelStillContext = createContext(false);

export const useIsFunnelStill = () => useContext(FunnelStillContext);

/**
 * True in an admin's test run of a funnel (`/admin/funnels/<slug>/try`). It runs for real, unlike
 * the preview, but still shows what a visitor sees.
 */
export const FunnelTestRunContext = createContext(false);

/**
 * True where an admin sees the funnel as a visitor would (the preview or a test run): their own
 * account, e.g. being on Pro already, must not change what the screens show.
 */
export function useAsVisitor() {
  // Both hooks run on every render (no short-circuit), as React requires.
  const preview = useIsFunnelPreview();
  const testRun = useContext(FunnelTestRunContext);
  return preview || testRun;
}
