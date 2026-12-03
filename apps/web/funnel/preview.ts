"use client";

import { createContext, useContext } from "react";

/**
 * True inside a screen preview (`FunnelPreviewScope`). The funnel editor used it while it lived in
 * web; apps/admin draws placeholders instead, so today only tests turn it on. Steps render there
 * as visitors see them but must not act on their own: no API calls for the visitor's session,
 * no analytics, no writes to the visitor store, no microphone, no sign-up, no autoplay. Screens
 * that show a visitor's own data use `preview-samples.ts` instead.
 */
export const FunnelPreviewContext = createContext(false);

export const useIsFunnelPreview = () => useContext(FunnelPreviewContext);

/**
 * True for a preview that holds still (the editor's board used it while it lived in web; only
 * tests turn it on now). Screens that play something on their own in a preview (the plan
 * loader's progress, the results' "Analyzing" pause) show one fixed moment instead, so a board of
 * many screens runs no timers.
 */
export const FunnelStillContext = createContext(false);

export const useIsFunnelStill = () => useContext(FunnelStillContext);

/**
 * True where an admin sees the funnel as a visitor would (the preview): their own account, e.g.
 * being on Pro already, must not change what the screens show.
 */
export const useAsVisitor = useIsFunnelPreview;
