"use client";

import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod";

/*
 * The width of the editor's preview panel, set by dragging the splitter and remembered in this
 * browser. A convenience, not a record: storage can be blocked, cleared or hold junk, so every
 * access is wrapped and anything that isn't a finite number falls back to the default.
 */

export const PREVIEW_WIDTH = {
  min: 360,
  default: 480,
  /** The screen list keeps at least this much of the window. */
  listMin: 480,
} as const;

const KEY = "speakup.funnel-preview-width";
const EVENT = "speakup:funnel-preview-width";
// The server can't know the window: this one gives the default width, so hydration agrees.
const SERVER_WINDOW_WIDTH = PREVIEW_WIDTH.default + PREVIEW_WIDTH.listMin;
const storedSchema = z.string().trim().min(1).pipe(z.coerce.number());
// Used when storage throws (blocked site data), so resizing still works on this page.
let unsaved: number = PREVIEW_WIDTH.default;

/** The widest the panel may be in a window this wide; never below the minimum. */
export function previewWidthMax(windowWidth: number): number {
  return Math.max(PREVIEW_WIDTH.min, windowWidth - PREVIEW_WIDTH.listMin);
}

export function clampPreviewWidth(width: number, windowWidth: number): number {
  return Math.round(Math.min(Math.max(width, PREVIEW_WIDTH.min), previewWidthMax(windowWidth)));
}

/** A stored width, or null when there is none or it isn't a finite number. */
export function parseStoredWidth(raw: string | null): number | null {
  const parsed = storedSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function readStored(): number {
  try {
    return parseStoredWidth(window.localStorage.getItem(KEY)) ?? PREVIEW_WIDTH.default;
  } catch {
    return unsaved;
  }
}

function subscribeStored(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function subscribeWindow(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/**
 * The preview panel's width, clamped to this window (recomputed as it resizes), its limits, and a
 * setter that clamps and remembers. The server snapshot is the default width.
 */
export function usePreviewWidth(): {
  width: number;
  min: number;
  max: number;
  setWidth: (width: number) => void;
} {
  const stored = useSyncExternalStore(subscribeStored, readStored, () => PREVIEW_WIDTH.default);
  const windowWidth = useSyncExternalStore(
    subscribeWindow,
    () => window.innerWidth,
    () => SERVER_WINDOW_WIDTH,
  );
  const setWidth = useCallback((next: number) => {
    const width = clampPreviewWidth(next, window.innerWidth);
    unsaved = width;
    try {
      window.localStorage.setItem(KEY, String(width));
    } catch {
      // Storage blocked: `unsaved` keeps the width for this page; it just isn't remembered.
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return {
    width: clampPreviewWidth(stored, windowWidth),
    min: PREVIEW_WIDTH.min,
    max: previewWidthMax(windowWidth),
    setWidth,
  };
}
