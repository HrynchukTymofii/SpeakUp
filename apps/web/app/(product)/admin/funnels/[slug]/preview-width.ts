"use client";

import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { z } from "zod";

/*
 * The width of the editor's preview panel, set by dragging the splitter and remembered in this
 * browser. A convenience, not a record: storage can be blocked, cleared or hold junk, so every
 * access is wrapped and anything that isn't a finite number falls back to the default.
 */

export const PREVIEW_WIDTH = {
  min: 320,
  default: 400,
  /**
   * The canvas and the side panel keep at least this much of the row: the 320 px side panel and
   * a canvas you can still work in at 1024 px.
   */
  listMin: 560,
  /** The splitter before the preview: `w-6` plus `mx-2` on each side (funnel-editor.tsx). */
  splitter: 40,
} as const;

const KEY = "speakup.funnel-preview-width";
const EVENT = "speakup:funnel-preview-width";
// The server can't measure the row: this one gives the default width, so hydration agrees.
const SERVER_ROW_WIDTH = PREVIEW_WIDTH.listMin + PREVIEW_WIDTH.splitter + PREVIEW_WIDTH.default;
const storedSchema = z.string().trim().min(1).pipe(z.coerce.number());
// Used when storage throws (blocked site data), so resizing still works on this page.
let unsaved: number = PREVIEW_WIDTH.default;
// Set while writes fail but reads may not (a full quota): storage then holds an older width, and
// reading it back would undo every resize, so this page's `unsaved` wins until a write succeeds.
let writeFailed = false;

/** Test-only: forget this page's unsaved width, as a fresh page load would. */
export function resetUnsavedPreviewWidth(): void {
  unsaved = PREVIEW_WIDTH.default;
  writeFailed = false;
}

/**
 * The widest the panel may be in a row this wide (the flex row holding the canvas and side panel,
 * the splitter and the preview, already net of the page padding and any scrollbar), so the rest
 * keeps `listMin`. A row too narrow for `min` + splitter + `listMin` still gives the panel its
 * minimum: the canvas is `min-w-0`, so it shrinks instead of the row overflowing. The editor only
 * shows from `lg` (1024 px), which leaves a row of at least ~940 px, so that is a safety net.
 */
export function previewWidthMax(rowWidth: number): number {
  return Math.max(PREVIEW_WIDTH.min, rowWidth - PREVIEW_WIDTH.splitter - PREVIEW_WIDTH.listMin);
}

export function clampPreviewWidth(width: number, rowWidth: number): number {
  return Math.round(Math.min(Math.max(width, PREVIEW_WIDTH.min), previewWidthMax(rowWidth)));
}

/** A stored width, or null when there is none or it isn't a finite number. */
export function parseStoredWidth(raw: string | null): number | null {
  const parsed = storedSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function readStored(): number {
  if (writeFailed) return unsaved;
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

/** The row's width, measured after each commit and whenever it or the window resizes. */
function useRowWidth(el: HTMLElement | null): number {
  // Starts at the server's guess so hydration agrees; the layout effect measures before paint.
  const [width, setWidth] = useState<number>(SERVER_ROW_WIDTH);
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      window.removeEventListener("resize", measure);
      observer?.disconnect();
    };
  }, [el]);
  return width;
}

/**
 * The preview panel's width, clamped to the row it sits in (re-measured as that resizes), its
 * limits, and a setter that clamps and remembers. The stored width itself is never overwritten by
 * the clamp, so a wider window brings it back. The server snapshot is the default width.
 */
export function usePreviewWidth(row: HTMLElement | null): {
  width: number;
  min: number;
  max: number;
  /** Clamps to the current limits. */
  clamp: (width: number) => number;
  /** Clamps and remembers. */
  setWidth: (width: number) => void;
} {
  const stored = useSyncExternalStore(subscribeStored, readStored, () => PREVIEW_WIDTH.default);
  const rowWidth = useRowWidth(row);
  const clamp = useCallback((next: number) => clampPreviewWidth(next, rowWidth), [rowWidth]);
  const setWidth = useCallback(
    (next: number) => {
      const width = clamp(next);
      unsaved = width;
      try {
        window.localStorage.setItem(KEY, String(width));
        writeFailed = false;
      } catch {
        // Storage blocked or full: `unsaved` keeps the width for this page; it just isn't
        // remembered.
        writeFailed = true;
      }
      window.dispatchEvent(new Event(EVENT));
    },
    [clamp],
  );
  return {
    width: clamp(stored),
    min: PREVIEW_WIDTH.min,
    max: previewWidthMax(rowWidth),
    clamp,
    setWidth,
  };
}
